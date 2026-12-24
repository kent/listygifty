require "test_helper"

class SendMorningIdeasDigestJobTest < ActiveSupport::TestCase
  setup do
    travel_to toronto(2026, 12, 8)
    @owner = User.create!(email: "morning-owner@example.com", clerk_user_id: "morning_owner", first_name: "Kent")
    @spouse = User.create!(email: "morning-spouse@example.com", clerk_user_id: "morning_spouse", first_name: "Sarah")
    @workspace = @owner.ensure_personal_workspace!

    @christmas = @workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    @christmas.holiday_users.create!(user: @owner, role: "owner")
    @christmas.holiday_users.create!(user: @spouse, role: "collaborator")

    @dad = @workspace.people.create!(name: "Dad", user: @owner)
    @mom = @workspace.people.create!(name: "Mom", user: @owner)
    ActionMailer::Base.deliveries.clear
  end

  teardown do
    ActionMailer::Base.deliveries.clear
  end

  test "sends once per morning to each member, links to filtered person, includes countdown, and hides location" do
    @christmas.gifts.create!(
      name: "Cast Iron Skillet",
      gift_status: gift_statuses(:idea),
      recipients: [ @dad ],
      location: "Top closet shelf"
    )
    @christmas.gifts.create!(name: "Coffee Grinder", gift_status: gift_statuses(:idea), recipients: [ @dad ])
    @christmas.gifts.create!(name: "Silk Scarf", gift_status: gift_statuses(:purchased), recipients: [ @mom ], location: "Garage box")

    SendMorningIdeasDigestJob.perform_now

    recipients = ActionMailer::Base.deliveries.flat_map(&:to).sort
    assert_equal [ @owner.email, @spouse.email ].sort, recipients

    mail = ActionMailer::Base.deliveries.find { |m| m.to == [ @owner.email ] }
    assert_equal "🎁 1 person still has ideas with nothing bought", mail.subject

    [ mail.text_part.decoded, mail.html_part.decoded ].each do |body|
      assert_includes body, "Christmas 2026"
      assert_includes body, "17 days until Christmas 2026"
      assert_includes body, "Dad"
      assert_includes body, "2 ideas"
      assert_includes body, "Cast Iron Skillet"
      assert_includes body, "Coffee Grinder"
      assert_includes body, "/holidays/#{@christmas.id}?person=#{@dad.id}"
      assert_includes body, "/email-preferences/#{@owner.email_preferences_token}"
      assert_not_includes body, "Mom"
      assert_not_includes body, "Top closet shelf"
      assert_not_includes body, "Garage box"
    end

    # Running again the same day does not send a duplicate
    assert_no_difference -> { ActionMailer::Base.deliveries.size } do
      SendMorningIdeasDigestJob.perform_now
    end

    # Next morning sends again
    travel 1.day
    assert_difference -> { ActionMailer::Base.deliveries.size }, 2 do
      SendMorningIdeasDigestJob.perform_now
    end
  end

  test "does not send when user opts out or when there is nothing to list" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])
    @owner.notification_prefs.update!(morning_ideas_digest_enabled: false)

    SendMorningIdeasDigestJob.perform_now

    assert_equal [ @spouse.email ], ActionMailer::Base.deliveries.flat_map(&:to)

    # Mark Dad's gift purchased so there's no one left to list
    @christmas.gifts.first.update!(gift_status: gift_statuses(:purchased))
    travel 1.day
    assert_no_difference -> { ActionMailer::Base.deliveries.size } do
      SendMorningIdeasDigestJob.perform_now
    end
  end

  test "send_for_user with force bypasses same-day dedupe for manual testing" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])

    assert SendMorningIdeasDigestJob.new.send_for_user(@owner)
    assert_not SendMorningIdeasDigestJob.new.send_for_user(@owner)
    assert SendMorningIdeasDigestJob.new.send_for_user(@owner, force: true)
    assert_equal 2, ActionMailer::Base.deliveries.size
  end

  private

  def toronto(*date)
    Time.find_zone("America/Toronto").local(*date, 7)
  end
end
