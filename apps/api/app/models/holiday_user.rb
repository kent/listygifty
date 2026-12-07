class HolidayUser < ApplicationRecord
  enum :role, { owner: "owner", collaborator: "collaborator" }, default: :collaborator

  # Existing memberships may still store "instant". They now use the daily digest.
  GIFT_NOTIFICATIONS = %w[instant daily off].freeze

  belongs_to :holiday
  belongs_to :user

  validates :user_id, uniqueness: { scope: :holiday_id }
  validates :gift_notifications, inclusion: { in: GIFT_NOTIFICATIONS }
  validates :daily_status_email, inclusion: { in: [ true, false ] }

  # Memberships that get their list's status by email this morning: the member
  # turned it on, and the list is live and inside the run-up to its date. A
  # list with no date has no run-up, so it always counts.
  scope :sending_daily_status, ->(today) {
    where(daily_status_email: true)
      .joins(:holiday)
      .where(holidays: { is_template: false, archived: false, completed: false })
      .where("holidays.date IS NULL OR holidays.date BETWEEN ? AND ?", today, today + GiftListStatus::STARTS_DAYS_OUT)
  }

  def self.normalize_gift_notifications(value)
    value == "instant" ? "daily" : value
  end
end
