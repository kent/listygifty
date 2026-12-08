namespace :emails do
  desc "Send a one-off morning ideas digest to a specific user by email (FORCE=1 bypasses dedupe/opt-out, DRY_RUN=1 previews)"
  task :send_morning_ideas_digest, [ :email ] => :environment do |_t, args|
    email = args[:email].to_s.strip.downcase
    abort "Usage: bin/rails 'emails:send_morning_ideas_digest[user@example.com]'" if email.blank?

    user = User.find_by(email: email)
    abort "No user found with email #{email}" unless user

    today = Time.current.in_time_zone(SendMorningIdeasDigestJob::DEFAULT_TIME_ZONE).to_date
    entries = MorningIdeasDigest.for_user(user, on: today)

    if ENV["DRY_RUN"] == "1"
      if entries.empty?
        puts "Nothing to send for #{user.email} on #{today}."
      else
        entries.each do |entry|
          puts "#{entry.holiday.name} (#{entry.days_until} days out):"
          entry.people.each do |person_entry|
            puts "  - #{person_entry.person.name}: #{person_entry.ideas.map(&:name).join(', ')}"
          end
        end
      end
      next
    end

    sent = SendMorningIdeasDigestJob.new.send_for_user(user, force: ENV["FORCE"] == "1")
    puts(sent ? "Sent morning ideas digest to #{user.email}." : "Skipped #{user.email} (nothing to send, opted out, or already sent today).")
  end

  desc "Send a one-off last-year recipients check-in email to a specific user by email (FORCE=1 bypasses dedupe/opt-out, DRY_RUN=1 previews)"
  task :send_last_year_recipients, [ :email ] => :environment do |_t, args|
    email = args[:email].to_s.strip.downcase
    abort "Usage: bin/rails 'emails:send_last_year_recipients[user@example.com]'" if email.blank?

    user = User.find_by(email: email)
    abort "No user found with email #{email}" unless user

    today = Time.current.in_time_zone(SendLastYearRecipientsJob::DEFAULT_TIME_ZONE).to_date
    comparisons = LastYearRecipientsDigest.for_user(user, on: today)

    if ENV["DRY_RUN"] == "1"
      if comparisons.empty?
        puts "Nothing to send for #{user.email} on #{today}."
      else
        comparisons.each do |comparison|
          puts "#{comparison.holiday.name} vs #{comparison.last_year_holidays.map(&:name).join(', ')}:"
          comparison.missing_people.each do |entry|
            puts "  - #{entry.person.name}: #{entry.last_year_gifts.map(&:name).join(', ')}"
          end
        end
      end
      next
    end

    count = SendLastYearRecipientsJob.new.send_for_user(user, force: ENV["FORCE"] == "1")
    puts(count.positive? ? "Sent #{count} last-year recipients email(s) to #{user.email}." : "Skipped #{user.email} (nothing to send, opted out, or already sent this season).")
  end

  desc "Send rendered sample previews of both digest emails to a single email address (DRY_RUN=1 previews)"
  task :send_samples, [ :email ] => :environment do |_t, args|
    begin
      recipient = MorningDigestSamples.validate_recipient!(args[:email])
    rescue ArgumentError => e
      abort "Usage: bin/rails 'emails:send_samples[user@example.com]' (#{e.message})"
    end

    dry_run = ENV["DRY_RUN"] == "1"
    messages = MorningDigestSamples.deliver_to(recipient, dry_run: dry_run)
    verb = dry_run ? "Dry run — would send" : "Sent"
    puts "#{verb} #{messages.size} sample email(s) to #{recipient}:"
    messages.each do |message|
      puts "  - #{message.subject}"
    end
  end
end
