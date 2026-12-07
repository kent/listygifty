# Each morning, sends the status of a gift list to every member who turned the
# daily status email on for it. It starts 20 days before the list's date and
# follows the run-up: what's left to buy, then what's bought but hasn't
# arrived, then what still needs wrapping (see GiftListStatus). A list stops
# sending once nothing is open, it's archived or marked complete, or its date
# has passed.
class SendListStatusEmailsJob < ApplicationJob
  queue_as :default

  KIND = "list_status".freeze
  TIME_ZONE = "America/Toronto".freeze

  def perform
    today = Time.current.in_time_zone(TIME_ZONE).to_date

    HolidayUser.sending_daily_status(today).includes(:user, :holiday).find_each do |membership|
      deliver(membership, today)
    rescue StandardError => e
      Rails.logger.error "[SendListStatusEmailsJob] Error for list #{membership.holiday_id}, user #{membership.user_id}: #{e.message}"
    end
  end

  private

  def deliver(membership, today)
    user = membership.user
    holiday = membership.holiday
    dedupe_key = "holiday:#{holiday.id}:#{today.iso8601}"

    user.with_lock do
      # One a day per list, however many times the job runs.
      next if EmailDelivery.by_user(user).by_kind(KIND).sent.exists?(dedupe_key: dedupe_key)

      status = GiftListStatus.new(holiday, on: today)
      next if status.clear?

      message = ListStatusMailer.daily_status(user, holiday, date: today, status: status)
      message.deliver_now
      EmailDelivery.log_sent!(
        user: user,
        kind: KIND,
        subject: message.subject,
        dedupe_key: dedupe_key,
        holiday: holiday,
        metadata: { phase: status.phase, counts: status.sections.to_h { |section| [ section.key, section.gifts.size ] } }
      )
      Rails.logger.info "[SendListStatusEmailsJob] Sent status of list #{holiday.id} to user #{user.id}"
    end
  end
end
