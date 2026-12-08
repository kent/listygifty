class AddMorningDigestPreferencesToNotificationPreferences < ActiveRecord::Migration[8.1]
  def change
    add_column :notification_preferences, :morning_ideas_digest_enabled, :boolean, default: true, null: false
    add_column :notification_preferences, :last_year_recipients_enabled, :boolean, default: true, null: false
  end
end
