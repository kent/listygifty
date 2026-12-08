require "test_helper"

class SendLastYearRecipientsJobTest < ActiveSupport::TestCase
  setup do
    travel_to toronto(2026, 12, 8)
    @owner = User.create!(email: "ly-owner@example.com", clerk_user_id: "ly_owner", first_name: "Kent")
    @workspace = @owner.ensure_personal_workspace!

    @christmas_2025 = @workspace.holidays.create!(name: "Christmas 2025", date: Date.new(2025, 12, 25), archived: true)
    @christmas_2025.holiday_users.create!(user: @owner, role: "owner")

    @christmas_2026 = @workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    @christmas_2026.holiday_users.create!(user: @owner, role: "owner")

    @aunt_linda = @workspace.people.create!(name: "Aunt Linda", user: @owner)
    ActionMailer::Base.deliveries.clear
  end

  teardown do
    ActionMailer::Base.deliveries.clear
  end

  test "sends once per holiday season, never daily, includes last year's gifts and hides location" do
    @christmas_2025.gifts.create!(
      name: "Cashmere Gloves",
      gift_status: gift_statuses(:done),
      recipients: [ @aunt_linda ],
      location: "Attic bin"
    )

    SendLastYearRecipientsJob.perform_now

    mail = ActionMailer::Base.deliveries.sole
    assert_equal [ @owner.email ], mail.to
    assert_equal "🎁 1 person you bought for last year isn't on Christmas 2026 yet", mail.subject

    [ mail.text_part.decoded, mail.html_part.decoded ].each do |body|
      assert_includes body, "Aunt Linda"
      assert_includes body, "Cashmere Gloves"
      assert_includes body, "17 days until Christmas 2026"
      assert_includes body, "/holidays/#{@christmas_2026.id}"
      assert_includes body, "/email-preferences/#{@owner.email_preferences_token}"
      assert_not_includes body, "Attic bin"
    end

    delivery = @owner.email_deliveries.sent.sole
    assert_equal "last_year_recipients", delivery.kind
    assert_equal @christmas_2026, delivery.holiday

    # Does NOT send again the next day (once per holiday season)
    travel 1.day
    assert_no_difference -> { ActionMailer::Base.deliveries.size } do
      SendLastYearRecipientsJob.perform_now
    end
  end

  test "respects opt-out preference and skips when no one is missing" do
    @christmas_2025.gifts.create!(name: "Cashmere Gloves", gift_status: gift_statuses(:done), recipients: [ @aunt_linda ])
    @owner.notification_prefs.update!(last_year_recipients_enabled: false)

    SendLastYearRecipientsJob.perform_now
    assert_empty ActionMailer::Base.deliveries

    @owner.notification_prefs.update!(last_year_recipients_enabled: true)
    @christmas_2026.gifts.create!(name: "Scarf", gift_status: gift_statuses(:idea), recipients: [ @aunt_linda ])

    SendLastYearRecipientsJob.perform_now
    assert_empty ActionMailer::Base.deliveries
  end

  test "send_for_user with force bypasses once-per-season dedupe for manual testing" do
    @christmas_2025.gifts.create!(name: "Cashmere Gloves", gift_status: gift_statuses(:done), recipients: [ @aunt_linda ])

    assert_equal 1, SendLastYearRecipientsJob.new.send_for_user(@owner)
    assert_equal 0, SendLastYearRecipientsJob.new.send_for_user(@owner)
    assert_equal 1, SendLastYearRecipientsJob.new.send_for_user(@owner, force: true)
    assert_equal 2, ActionMailer::Base.deliveries.size
  end

  private

  def toronto(*date)
    Time.find_zone("America/Toronto").local(*date, 7, 15)
  end
end
