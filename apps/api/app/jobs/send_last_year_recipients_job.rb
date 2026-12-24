# Sends each eligible user a once-per-holiday-season email listing people they
# bought gifts for on last year's equivalent list who do not have any gifts or
# ideas on this year's list yet.
class SendLastYearRecipientsJob < ApplicationJob
  queue_as :default

  KIND = "last_year_recipients".freeze
  DEFAULT_TIME_ZONE = "America/Toronto".freeze

  def perform(now: Time.current)
    User.includes(:notification_preference).find_each do |user|
      send_for_user(user, now: now)
    rescue StandardError => e
      Rails.logger.error "[SendLastYearRecipientsJob] Error for user #{user.id}: #{e.message}"
    end
  end

  def send_for_user(user, now: Time.current, force: false)
    return 0 if !force && user.notification_preference&.last_year_recipients_enabled == false

    today = now.in_time_zone(user_time_zone(user)).to_date
    comparisons = LastYearRecipientsDigest.for_user(user, on: today)
    return 0 if comparisons.empty?

    sent_count = 0

    comparisons.each do |comparison|
      sent_count += 1 if deliver_comparison(user, comparison, today: today, force: force)
    end

    sent_count
  end

  private

  def deliver_comparison(user, comparison, today:, force:)
    holiday = comparison.holiday
    dedupe_key = "holiday:#{holiday.id}:season:#{holiday.date.year}"

    user.with_lock do
      already_sent = EmailDelivery.by_user(user).by_kind(KIND).sent.exists?(dedupe_key: dedupe_key)
      return false if already_sent && !force

      message = MorningDigestMailer.last_year_recipients(user, comparison, date: today)
      message.deliver_now

      log_key = already_sent ? "manual:#{SecureRandom.uuid}" : dedupe_key
      EmailDelivery.log_sent!(
        user: user,
        kind: KIND,
        subject: message.subject,
        dedupe_key: log_key,
        holiday: holiday,
        metadata: {
          last_year_holiday_ids: comparison.last_year_holidays.map(&:id),
          missing_people_count: comparison.missing_people.size,
          forced: force
        }
      )
      Rails.logger.info "[SendLastYearRecipientsJob] Sent last-year recipients check-in for list #{holiday.id} to user #{user.id}"
      true
    end
  rescue ActiveRecord::RecordNotUnique
    Rails.logger.info "[SendLastYearRecipientsJob] Skipping list #{holiday.id} for user #{user.id} - already sent this season"
    false
  end

  def user_time_zone(user)
    tz = user.respond_to?(:time_zone) ? user.time_zone.presence : nil
    tz || DEFAULT_TIME_ZONE
  end
end
