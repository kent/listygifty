require "stringio"

namespace :emails do
  def with_recorded_output
    buffer = []
    yield buffer
  rescue StandardError => e
    line = "Error: #{e.class}: #{e.message}"
    buffer << line
    warn line
    raise
  ensure
    upload_task_output(buffer.join("\n")) if buffer.any?
  end

  def record_info(buffer, message)
    buffer << message
    puts message
  end

  def record_abort(buffer, message)
    buffer << message
    upload_task_output(buffer.join("\n"))
    abort message
  end

  def upload_task_output(text)
    object_name = ENV["TASK_OUTPUT_GCS_OBJECT"].to_s.strip
    bucket_name = ENV["ACTIVE_STORAGE_BUCKET"].to_s.strip
    return if object_name.blank? || bucket_name.blank?
    return unless object_name.start_with?("task-outputs/") && !object_name.include?("..")

    require "google/cloud/storage"
    storage = Google::Cloud::Storage.new(project_id: ENV["GOOGLE_CLOUD_PROJECT"])
    bucket = storage.bucket(bucket_name, skip_lookup: true)
    bucket.create_file(StringIO.new("#{text}\n"), object_name, content_type: "text/plain")
  rescue StandardError => e
    warn "Warning: failed to upload task output to gs://#{bucket_name}/#{object_name}: #{e.message}"
  end

  def find_user_by_email_ci(raw_email, buffer)
    email = raw_email.to_s.strip.downcase
    record_abort(buffer, "Email argument is required.") if email.blank?

    user = User.where("LOWER(email) = ?", email).first
    record_abort(buffer, "No user found with email #{email}") unless user
    user
  end

  def ensure_production_mailer_configured!(dry_run:, buffer:)
    return if dry_run || !Rails.env.production?

    token = ENV["POSTMARK_API_TOKEN"].presence || ENV["POSTMARK_API_KEY"].presence
    record_abort(buffer, "POSTMARK_API_TOKEN is missing in production; cannot deliver email.") if token.blank?
    record_abort(buffer, "ActionMailer perform_deliveries is disabled.") unless ActionMailer::Base.perform_deliveries
    unless ActionMailer::Base.delivery_method == :postmark
      record_abort(buffer, "Expected ActionMailer delivery_method :postmark, got #{ActionMailer::Base.delivery_method.inspect}.")
    end
  end

  desc "Send a one-off morning ideas digest to a specific user by email (FORCE=1 bypasses dedupe/opt-out/daily-status skip, DRY_RUN=1 previews)"
  task :send_morning_ideas_digest, [ :email ] => :environment do |_t, args|
    with_recorded_output do |buffer|
      user = find_user_by_email_ci(args[:email], buffer)
      dry_run = ENV["DRY_RUN"] == "1"
      force = ENV["FORCE"] == "1"
      today = Time.current.in_time_zone(SendMorningIdeasDigestJob::DEFAULT_TIME_ZONE).to_date
      entries = MorningIdeasDigest.for_user(user, on: today, include_daily_status_lists: force)

      if dry_run
        if entries.empty?
          record_info(buffer, "Dry run — nothing to send for #{user.email} on #{today}.")
        else
          record_info(buffer, "Dry run — would send morning ideas digest to #{user.email}:")
          entries.each do |entry|
            record_info(buffer, "  #{entry.holiday.name} (#{entry.days_until} days out):")
            entry.people.each do |person_entry|
              record_info(buffer, "    - #{person_entry.person.name}: #{person_entry.ideas.map(&:name).join(', ')}")
            end
          end
        end
        next
      end

      ensure_production_mailer_configured!(dry_run: false, buffer: buffer)

      sent = SendMorningIdeasDigestJob.new.send_for_user(user, force: force)
      unless sent
        reason = if !force && user.notification_preference&.morning_ideas_digest_enabled == false
          "user opted out (pass FORCE=1 to override)"
        elsif entries.empty?
          if !force && MorningIdeasDigest.for_user(user, on: today, include_daily_status_lists: true).any?
            "skipped because the per-list daily status email is already active for all eligible lists (pass FORCE=1 to test anyway)"
          else
            "no active upcoming lists (within #{MorningIdeasDigest::WINDOW_DAYS} days) with people who have ideas and nothing bought"
          end
        else
          "already sent today (pass FORCE=1 to resend)"
        end
        record_abort(buffer, "Sent 0 morning ideas digest emails to #{user.email}: #{reason}.")
      end

      record_info(buffer, "Sent 1 morning ideas digest email to #{user.email} (#{entries.sum { |e| e.people.size }} people across #{entries.size} list(s)).")
    end
  end

  desc "Send a one-off last-year recipients check-in email to a specific user by email (FORCE=1 bypasses dedupe/opt-out, DRY_RUN=1 previews)"
  task :send_last_year_recipients, [ :email ] => :environment do |_t, args|
    with_recorded_output do |buffer|
      user = find_user_by_email_ci(args[:email], buffer)
      dry_run = ENV["DRY_RUN"] == "1"
      force = ENV["FORCE"] == "1"
      today = Time.current.in_time_zone(SendLastYearRecipientsJob::DEFAULT_TIME_ZONE).to_date
      comparisons = LastYearRecipientsDigest.for_user(user, on: today)

      if dry_run
        if comparisons.empty?
          record_info(buffer, "Dry run — nothing to send for #{user.email} on #{today}.")
        else
          record_info(buffer, "Dry run — would send #{comparisons.size} last-year recipients email(s) to #{user.email}:")
          comparisons.each do |comparison|
            record_info(buffer, "  #{comparison.holiday.name} vs #{comparison.last_year_holidays.map(&:name).join(', ')}:")
            comparison.missing_people.each do |entry|
              record_info(buffer, "    - #{entry.person.name}: #{entry.last_year_gifts.map(&:name).join(', ')}")
            end
          end
        end
        next
      end

      ensure_production_mailer_configured!(dry_run: false, buffer: buffer)

      count = SendLastYearRecipientsJob.new.send_for_user(user, force: force)
      if count.zero?
        reason = if !force && user.notification_preference&.last_year_recipients_enabled == false
          "user opted out (pass FORCE=1 to override)"
        elsif comparisons.empty?
          "no upcoming lists with matching last-year recipients missing from this year"
        else
          "already sent this season (pass FORCE=1 to resend)"
        end
        record_abort(buffer, "Sent 0 last-year recipients emails to #{user.email}: #{reason}.")
      end

      record_info(buffer, "Sent #{count} last-year recipients email(s) to #{user.email}.")
    end
  end

  desc "Send rendered sample previews of both digest emails to a single email address (DRY_RUN=1 previews)"
  task :send_samples, [ :email ] => :environment do |_t, args|
    with_recorded_output do |buffer|
      begin
        recipient = MorningDigestSamples.validate_recipient!(args[:email])
      rescue ArgumentError => e
        record_abort(buffer, "Usage: bin/rails 'emails:send_samples[user@example.com]' (#{e.message})")
      end

      dry_run = ENV["DRY_RUN"] == "1"
      ensure_production_mailer_configured!(dry_run: dry_run, buffer: buffer)

      messages = MorningDigestSamples.deliver_to(recipient, dry_run: dry_run)
      record_abort(buffer, "Sent 0 sample emails to #{recipient}.") if messages.empty?

      verb = dry_run ? "Dry run — would send" : "Sent"
      record_info(buffer, "#{verb} #{messages.size} sample email(s) to #{recipient}:")
      messages.each do |message|
        record_info(buffer, "  - #{message.subject}")
      end
    end
  end
end
