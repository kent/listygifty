namespace :emails do
  def find_user_by_email_ci(raw_email)
    email = raw_email.to_s.strip.downcase
    abort "Email argument is required." if email.blank?

    user = User.where("LOWER(email) = ?", email).first
    abort "No user found with email #{email}" unless user
    user
  end

  def ensure_production_mailer_configured!(dry_run:)
    return if dry_run || !Rails.env.production?

    token = ENV["POSTMARK_API_TOKEN"].presence || ENV["POSTMARK_API_KEY"].presence
    abort "POSTMARK_API_TOKEN is missing in production; cannot deliver email." if token.blank?
    abort "ActionMailer perform_deliveries is disabled." unless ActionMailer::Base.perform_deliveries
    abort "Expected ActionMailer delivery_method :postmark, got #{ActionMailer::Base.delivery_method.inspect}." unless ActionMailer::Base.delivery_method == :postmark
  end

  desc "Send a one-off morning ideas digest to a specific user by email (FORCE=1 bypasses dedupe/opt-out, DRY_RUN=1 previews)"
  task :send_morning_ideas_digest, [ :email ] => :environment do |_t, args|
    user = find_user_by_email_ci(args[:email])
    dry_run = ENV["DRY_RUN"] == "1"
    force = ENV["FORCE"] == "1"
    today = Time.current.in_time_zone(SendMorningIdeasDigestJob::DEFAULT_TIME_ZONE).to_date
    entries = MorningIdeasDigest.for_user(user, on: today)

    if dry_run
      if entries.empty?
        puts "Dry run — nothing to send for #{user.email} on #{today}."
      else
        puts "Dry run — would send morning ideas digest to #{user.email}:"
        entries.each do |entry|
          puts "  #{entry.holiday.name} (#{entry.days_until} days out):"
          entry.people.each do |person_entry|
            puts "    - #{person_entry.person.name}: #{person_entry.ideas.map(&:name).join(', ')}"
          end
        end
      end
      next
    end

    ensure_production_mailer_configured!(dry_run: false)

    sent = SendMorningIdeasDigestJob.new.send_for_user(user, force: force)
    unless sent
      reason = if !force && user.notification_preference&.morning_ideas_digest_enabled == false
        "user opted out (pass FORCE=1 to override)"
      elsif entries.empty?
        "no active upcoming lists (within #{MorningIdeasDigest::WINDOW_DAYS} days) with people who have ideas and nothing bought"
      else
        "already sent today (pass FORCE=1 to resend)"
      end
      abort "Sent 0 morning ideas digest emails to #{user.email}: #{reason}."
    end

    puts "Sent 1 morning ideas digest email to #{user.email} (#{entries.sum { |e| e.people.size }} people across #{entries.size} list(s))."
  end

  desc "Send a one-off last-year recipients check-in email to a specific user by email (FORCE=1 bypasses dedupe/opt-out, DRY_RUN=1 previews)"
  task :send_last_year_recipients, [ :email ] => :environment do |_t, args|
    user = find_user_by_email_ci(args[:email])
    dry_run = ENV["DRY_RUN"] == "1"
    force = ENV["FORCE"] == "1"
    today = Time.current.in_time_zone(SendLastYearRecipientsJob::DEFAULT_TIME_ZONE).to_date
    comparisons = LastYearRecipientsDigest.for_user(user, on: today)

    if dry_run
      if comparisons.empty?
        puts "Dry run — nothing to send for #{user.email} on #{today}."
      else
        puts "Dry run — would send #{comparisons.size} last-year recipients email(s) to #{user.email}:"
        comparisons.each do |comparison|
          puts "  #{comparison.holiday.name} vs #{comparison.last_year_holidays.map(&:name).join(', ')}:"
          comparison.missing_people.each do |entry|
            puts "    - #{entry.person.name}: #{entry.last_year_gifts.map(&:name).join(', ')}"
          end
        end
      end
      next
    end

    ensure_production_mailer_configured!(dry_run: false)

    count = SendLastYearRecipientsJob.new.send_for_user(user, force: force)
    if count.zero?
      reason = if !force && user.notification_preference&.last_year_recipients_enabled == false
        "user opted out (pass FORCE=1 to override)"
      elsif comparisons.empty?
        "no upcoming lists with matching last-year recipients missing from this year"
      else
        "already sent this season (pass FORCE=1 to resend)"
      end
      abort "Sent 0 last-year recipients emails to #{user.email}: #{reason}."
    end

    puts "Sent #{count} last-year recipients email(s) to #{user.email}."
  end

  desc "Send rendered sample previews of both digest emails to a single email address (DRY_RUN=1 previews)"
  task :send_samples, [ :email ] => :environment do |_t, args|
    begin
      recipient = MorningDigestSamples.validate_recipient!(args[:email])
    rescue ArgumentError => e
      abort "Usage: bin/rails 'emails:send_samples[user@example.com]' (#{e.message})"
    end

    dry_run = ENV["DRY_RUN"] == "1"
    ensure_production_mailer_configured!(dry_run: dry_run)

    messages = MorningDigestSamples.deliver_to(recipient, dry_run: dry_run)
    abort "Sent 0 sample emails to #{recipient}." if messages.empty?

    verb = dry_run ? "Dry run — would send" : "Sent"
    puts "#{verb} #{messages.size} sample email(s) to #{recipient}:"
    messages.each do |message|
      puts "  - #{message.subject}"
    end
  end
end
