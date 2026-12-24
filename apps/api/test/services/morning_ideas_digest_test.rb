require "test_helper"

class MorningIdeasDigestTest < ActiveSupport::TestCase
  setup do
    @today = Date.new(2026, 12, 8)
    @owner = User.create!(email: "digest-owner@example.com", clerk_user_id: "digest_owner", first_name: "Kent")
    @spouse = User.create!(email: "digest-spouse@example.com", clerk_user_id: "digest_spouse", first_name: "Sarah")
    @stranger = User.create!(email: "digest-stranger@example.com", clerk_user_id: "digest_stranger", first_name: "Alex")
    @workspace = @owner.ensure_personal_workspace!

    @christmas = @workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    @christmas.holiday_users.create!(user: @owner, role: "owner")
    @christmas.holiday_users.create!(user: @spouse, role: "collaborator")

    @mom = @workspace.people.create!(name: "Mom", user: @owner)
    @dad = @workspace.people.create!(name: "Dad", user: @owner)
    @josh = @workspace.people.create!(name: "Josh", user: @owner)
  end

  test "includes people with ideas and nothing bought, excludes anyone with a bought or later status" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])
    @christmas.gifts.create!(name: "Coffee Grinder", gift_status: gift_statuses(:idea), recipients: [ @dad ])
    @christmas.gifts.create!(name: "Scarf", gift_status: gift_statuses(:idea), recipients: [ @mom ])
    @christmas.gifts.create!(name: "Tea Set", gift_status: gift_statuses(:purchased), recipients: [ @mom ])
    @christmas.gifts.create!(name: "Lego Set", gift_status: gift_statuses(:delivered), recipients: [ @josh ])
    @christmas.gifts.create!(name: "Unassigned Idea", gift_status: gift_statuses(:idea), recipients: [])

    entries = MorningIdeasDigest.for_user(@owner, on: @today)
    assert_equal 1, entries.size
    entry = entries.sole
    assert_equal @christmas, entry.holiday
    assert_equal 17, entry.days_until
    assert_equal [ @dad ], entry.people.map(&:person)
    assert_equal [ "Coffee Grinder", "Skillet" ], entry.people.sole.ideas.map(&:name).sort
  end

  test "recognizes custom bought statuses like Wrapped and Given, and unbought like To Buy" do
    wrapped = GiftStatus.create!(name: "Wrapped", position: 6)
    given = GiftStatus.create!(name: "Given", position: 7)
    to_buy = GiftStatus.create!(name: "To Buy", position: 0)

    @christmas.gifts.create!(name: "Hat", gift_status: to_buy, recipients: [ @dad ])
    @christmas.gifts.create!(name: "Sweater", gift_status: wrapped, recipients: [ @mom ])
    @christmas.gifts.create!(name: "Book", gift_status: given, recipients: [ @josh ])

    entries = MorningIdeasDigest.for_user(@owner, on: @today)
    assert_equal [ @dad ], entries.sole.people.map(&:person)
  end

  test "handles multi-recipient gifts per person: one covered recipient does not hide an uncovered recipient" do
    @christmas.gifts.create!(name: "Board Game", gift_status: gift_statuses(:idea), recipients: [ @mom, @dad ])
    @christmas.gifts.create!(name: "Candle", gift_status: gift_statuses(:purchased), recipients: [ @mom ])

    entries = MorningIdeasDigest.for_user(@owner, on: @today)
    assert_equal [ @dad ], entries.sole.people.map(&:person)
    assert_equal [ "Board Game" ], entries.sole.people.sole.ideas.map(&:name)
  end

  test "a bought multi-recipient gift covers all its recipients" do
    @christmas.gifts.create!(name: "Board Game", gift_status: gift_statuses(:idea), recipients: [ @mom, @dad ])
    @christmas.gifts.create!(name: "Air Hockey Table", gift_status: gift_statuses(:in_transit), recipients: [ @mom, @dad ])

    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)
  end

  test "includes shared list members and never includes non-members" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])

    assert_equal 1, MorningIdeasDigest.for_user(@owner, on: @today).size
    assert_equal 1, MorningIdeasDigest.for_user(@spouse, on: @today).size
    assert_empty MorningIdeasDigest.for_user(@stranger, on: @today)
  end

  test "excludes holidays whose date has passed, is beyond 45 days, is nil, or is archived/completed" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])

    # Passed date
    @christmas.update!(date: @today - 1)
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)

    # More than 45 days out
    @christmas.update!(date: @today + 46)
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)

    # Exactly 45 days out is included
    @christmas.update!(date: @today + 45)
    assert_equal 1, MorningIdeasDigest.for_user(@owner, on: @today).size

    # Exactly today (0 days out) is included
    @christmas.update!(date: @today)
    assert_equal 0, MorningIdeasDigest.for_user(@owner, on: @today).sole.days_until

    # Nil date excluded
    @christmas.update!(date: nil)
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)

    # Archived / completed excluded
    @christmas.update!(date: @today + 10, archived: true)
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)

    @christmas.update!(archived: false, completed: true)
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)
  end

  test "excludes lists that are already actively sending the per-list daily status email" do
    @christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ @dad ])
    @christmas.holiday_users.find_by!(user: @owner).update!(daily_status_email: true)

    # 17 days out (<= 20): daily_status_email is active for owner, so morning ideas digest steps aside
    assert_empty MorningIdeasDigest.for_user(@owner, on: @today)
    # Collaborator did NOT turn on daily_status_email, so they still get morning ideas digest
    assert_equal 1, MorningIdeasDigest.for_user(@spouse, on: @today).size

    # 30 days out (> 20, <= 45): daily_status_email is NOT active yet, so owner gets morning ideas digest
    @christmas.update!(date: @today + 30)
    assert_equal 1, MorningIdeasDigest.for_user(@owner, on: @today).size
  end
end
