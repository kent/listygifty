# Sends each eligible user a daily morning digest listing everyone on their
# upcoming active gift lists (within 45 days) who has gift ideas but nothing
# bought yet. Runs at 7 AM America/Toronto (or the user's time zone if set).
class SendMorningIdeasDigestJob < ApplicationJob
  queue_as :default

  KIND = "morning_ideas_digest".freeze
  DEFAULT_TIME_ZONE = "America/Toronto".freeze

  def perform(now: Time.current)
    User.includes(:notification_preference).find_each do |user|
      send_for_user(user, now: now)
    rescue StandardError => e
      Rails.logger.error "[SendMorningIdeasDigestJob] Error for user #{user.id}: #{e.message}"
    end
  end

  def send_for_user(user, now: Time.current, force: false)
    return false if !force && user.notification_preference&.morning_ideas_digest_enabled == false

    today = now.in_time_zone(user_time_zone(user)).to_date
    dedupe_key = "morning_ideas:#{today.iso8601}"

    user.with_lock do
      already_sent = EmailDelivery.by_user(user).by_kind(KIND).sent.exists?(dedupe_key: dedupe_key)
      return false if already_sent && !force

      entries = MorningIdeasDigest.for_user(user, on: today, include_daily_status_lists: force)
      return false if entries.empty?

      message = MorningDigestMailer.unbought_ideas(user, entries, date: today)
      message.deliver_now

      log_key = already_sent ? "manual:#{SecureRandom.uuid}" : dedupe_key
      EmailDelivery.log_sent!(
        user: user,
        kind: KIND,
        subject: message.subject,
        dedupe_key: log_key,
        holiday: entries.one? ? entries.first.holiday : nil,
        metadata: {
          holiday_ids: entries.map { |entry| entry.holiday.id },
          people_count: entries.sum { |entry| entry.people.size },
          forced: force
        }
      )
      Rails.logger.info "[SendMorningIdeasDigestJob] Sent morning ideas digest to user #{user.id}"
      true
    end
  rescue ActiveRecord::RecordNotUnique
    Rails.logger.info "[SendMorningIdeasDigestJob] Skipping user #{user.id} - already sent for #{today}"
    false
  end

  private

  def user_time_zone(user)
    tz = user.respond_to?(:time_zone) ? user.time_zone.presence : nil
    tz || DEFAULT_TIME_ZONE
  end
end
