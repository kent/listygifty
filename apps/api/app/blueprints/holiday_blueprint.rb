class HolidayBlueprint < ApplicationBlueprint
  fields :name, :date, :icon, :is_template, :completed, :archived, :created_at, :updated_at

  field :share_token do |holiday, options|
    current_user = options[:current_user]
    membership = HolidayBlueprint.membership_for(holiday, current_user)
    membership&.role == "owner" ? holiday.share_token : nil
  end

  field :is_owner do |holiday, options|
    current_user = options[:current_user]
    HolidayBlueprint.membership_for(holiday, current_user)&.role == "owner"
  end

  field :role do |holiday, options|
    current_user = options[:current_user]
    HolidayBlueprint.membership_for(holiday, current_user)&.role
  end

  # The current user's own setting for emails about gifts added to this list.
  field :gift_notifications do |holiday, options|
    membership = HolidayBlueprint.membership_for(holiday, options[:current_user])
    HolidayUser.normalize_gift_notifications(membership&.gift_notifications)
  end

  # Whether the current user gets this list's status by email each morning.
  field :daily_status_email do |holiday, options|
    HolidayBlueprint.membership_for(holiday, options[:current_user])&.daily_status_email
  end

  field :collaborator_count do |holiday|
    holiday.holiday_users.size
  end

  view :gift_context do
    fields :name, :date, :icon
  end

  view :with_gifts do
    association :gifts, blueprint: GiftBlueprint
  end

  view :with_collaborators do
    association :holiday_users, blueprint: HolidayUserBlueprint, name: :collaborators
  end

  def self.membership_for(holiday, current_user)
    return nil unless current_user

    holiday.holiday_users.find { |holiday_user| holiday_user.user_id == current_user.id }
  end
end
