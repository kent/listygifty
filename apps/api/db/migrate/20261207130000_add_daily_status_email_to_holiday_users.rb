class AddDailyStatusEmailToHolidayUsers < ActiveRecord::Migration[8.1]
  def change
    add_column :holiday_users, :daily_status_email, :boolean, default: false, null: false
  end
end
