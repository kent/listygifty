require "test_helper"

class LastYearRecipientsDigestTest < ActiveSupport::TestCase
  setup do
    @today = Date.new(2026, 12, 8)
    @user = User.create!(email: "lastyear-owner@example.com", clerk_user_id: "lastyear_owner", first_name: "Kent")
    @stranger = User.create!(email: "lastyear-stranger@example.com", clerk_user_id: "lastyear_stranger", first_name: "Alex")
    @workspace = @user.ensure_personal_workspace!

    @christmas_2025 = @workspace.holidays.create!(name: "Christmas 2025", date: Date.new(2025, 12, 25), archived: true)
    @christmas_2025.holiday_users.create!(user: @user, role: "owner")

    @christmas_2026 = @workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    @christmas_2026.holiday_users.create!(user: @user, role: "owner")

    @mom = @workspace.people.create!(name: "Mom", user: @user)
    @aunt_linda = @workspace.people.create!(name: "Aunt Linda", user: @user)
    @uncle_mark = @workspace.people.create!(name: "Uncle Mark", user: @user)
    @cousin_sam = @workspace.people.create!(name: "Cousin Sam", user: @user)
  end

  test "lists people bought for last year who have no gift or idea at all this year" do
    @christmas_2025.gifts.create!(name: "Cashmere Gloves", gift_status: gift_statuses(:done), recipients: [ @aunt_linda ])
    @christmas_2025.gifts.create!(name: "Candle Set", gift_status: gift_statuses(:purchased), recipients: [ @aunt_linda ])
    @christmas_2025.gifts.create!(name: "Scotch", gift_status: gift_statuses(:delivered), recipients: [ @uncle_mark ])
    @christmas_2025.gifts.create!(name: "Unbought Idea", gift_status: gift_statuses(:idea), recipients: [ @cousin_sam ])
    @christmas_2025.gifts.create!(name: "Sweater", gift_status: gift_statuses(:done), recipients: [ @mom ])

    # Mom has an idea this year, so she should NOT be flagged as missing
    @christmas_2026.gifts.create!(name: "Tea Sampler", gift_status: gift_statuses(:idea), recipients: [ @mom ])

    comparisons = LastYearRecipientsDigest.for_user(@user, on: @today)
    assert_equal 1, comparisons.size

    comparison = comparisons.sole
    assert_equal @christmas_2026, comparison.holiday
    assert_equal [ @christmas_2025 ], comparison.last_year_holidays
    assert_equal 17, comparison.days_until
    assert_equal [ @aunt_linda, @uncle_mark ], comparison.missing_people.map(&:person)

    linda_entry = comparison.missing_people.find { |entry| entry.person == @aunt_linda }
    assert_equal [ "Candle Set", "Cashmere Gloves" ], linda_entry.last_year_gifts.map(&:name).sort
  end

  test "matches holiday names regardless of year placement or punctuation, and ignores other years or unrelated holidays" do
    @christmas_2025.update!(name: "2025 - Christmas", date: nil)
    @christmas_2025.gifts.create!(name: "Gloves", gift_status: gift_statuses(:done), recipients: [ @aunt_linda ])

    # 2024 list should NOT match 2026
    christmas_2024 = @workspace.holidays.create!(name: "Christmas 2024", date: Date.new(2024, 12, 25))
    christmas_2024.holiday_users.create!(user: @user, role: "owner")
    christmas_2024.gifts.create!(name: "Old Gift", gift_status: gift_statuses(:done), recipients: [ @uncle_mark ])

    # Birthday 2025 should NOT match Christmas 2026
    birthday_2025 = @workspace.holidays.create!(name: "Mom's Birthday 2025", date: Date.new(2025, 12, 20))
    birthday_2025.holiday_users.create!(user: @user, role: "owner")
    birthday_2025.gifts.create!(name: "Cake", gift_status: gift_statuses(:done), recipients: [ @cousin_sam ])

    comparisons = LastYearRecipientsDigest.for_user(@user, on: @today)
    assert_equal [ @aunt_linda ], comparisons.sole.missing_people.map(&:person)
  end

  test "handles multi-recipient gifts from last year and duplicate person records by name" do
    @christmas_2025.gifts.create!(name: "Family Hamper", gift_status: gift_statuses(:purchased), recipients: [ @aunt_linda, @uncle_mark ])

    # Separate Person record with the same name on this year's list still counts as covered
    duplicate_linda = @workspace.people.create!(name: "  aunt linda ", user: @user)
    @christmas_2026.gifts.create!(name: "Scarf", gift_status: gift_statuses(:idea), recipients: [ duplicate_linda ])

    comparisons = LastYearRecipientsDigest.for_user(@user, on: @today)
    assert_equal [ @uncle_mark ], comparisons.sole.missing_people.map(&:person)
  end

  test "only compares holidays the user belongs to and within the 45-day upcoming window" do
    @christmas_2025.gifts.create!(name: "Gloves", gift_status: gift_statuses(:done), recipients: [ @aunt_linda ])

    assert_empty LastYearRecipientsDigest.for_user(@stranger, on: @today)

    # Passed holiday
    @christmas_2026.update!(date: @today - 1)
    assert_empty LastYearRecipientsDigest.for_user(@user, on: @today)

    # Too far out (> 45 days)
    @christmas_2026.update!(date: @today + 46)
    assert_empty LastYearRecipientsDigest.for_user(@user, on: @today)
  end
end
