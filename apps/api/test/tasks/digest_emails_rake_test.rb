require "test_helper"
require "rake"

class DigestEmailsRakeTest < ActiveSupport::TestCase
  setup do
    travel_to Time.find_zone("America/Toronto").local(2026, 12, 8, 7)
    @rake = Rake::Application.new
    Rake.application = @rake
    Rake::Task.define_task(:environment)
    load Rails.root.join("lib/tasks/digest_emails.rake")
    ActionMailer::Base.deliveries.clear
    @original_dry_run = ENV["DRY_RUN"]
    @original_force = ENV["FORCE"]
  end

  teardown do
    ENV["DRY_RUN"] = @original_dry_run
    ENV["FORCE"] = @original_force
    ActionMailer::Base.deliveries.clear
  end

  test "emails:send_samples delivers both preview emails to a single normalized recipient and prints a summary" do
    ENV["DRY_RUN"] = nil
    output = capture_io { @rake["emails:send_samples"].invoke("Kent.Fenwick@Example.com") }.first

    assert_equal 2, ActionMailer::Base.deliveries.size
    assert_equal [ [ "kent.fenwick@example.com" ], [ "kent.fenwick@example.com" ] ], ActionMailer::Base.deliveries.map(&:to)
    assert_includes output, "Sent 2 sample email(s) to kent.fenwick@example.com:"
    assert_includes output, "3 people still have ideas with nothing bought"
    assert_includes output, "2 people you bought for last year aren't on Christmas 2026 yet"
  end

  test "emails:send_samples supports DRY_RUN=1 without delivering" do
    ENV["DRY_RUN"] = "1"
    output = capture_io { @rake["emails:send_samples"].invoke("kent@example.com") }.first

    assert_empty ActionMailer::Base.deliveries
    assert_includes output, "Dry run — would send 2 sample email(s) to kent@example.com:"
  end

  test "emails:send_samples rejects blank, invalid, or multi-recipient email addresses" do
    [ "", "not-an-email", "a@example.com,b@example.com", "a@example.com;b@example.com", "a@example.com b@example.com" ].each do |bad_email|
      assert_raises(ArgumentError, "Expected #{bad_email.inspect} to be rejected") do
        MorningDigestSamples.validate_recipient!(bad_email)
      end
    end
  end

  test "emails:send_morning_ideas_digest matches email case-insensitively and exits non-zero when 0 emails are sent" do
    user = User.create!(email: "case-test@example.com", clerk_user_id: "case_test_morning", first_name: "Kent")
    workspace = user.ensure_personal_workspace!
    christmas = workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    christmas.holiday_users.create!(user: user, role: "owner")
    dad = workspace.people.create!(name: "Dad", user: user)
    christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ dad ])

    ENV["DRY_RUN"] = nil
    ENV["FORCE"] = nil
    output = capture_io { @rake["emails:send_morning_ideas_digest"].invoke("Case-Test@Example.com") }.first

    assert_equal 1, ActionMailer::Base.deliveries.size
    assert_includes output, "Sent 1 morning ideas digest email to case-test@example.com"

    # Re-running the same day without FORCE=1 sends 0 emails and aborts (non-zero exit)
    @rake["emails:send_morning_ideas_digest"].reenable
    _out, err = capture_io do
      assert_raises(SystemExit) { @rake["emails:send_morning_ideas_digest"].invoke("Case-Test@Example.com") }
    end
    assert_includes err, "Sent 0 morning ideas digest emails to case-test@example.com: already sent today"
  end

  test "emails:send_morning_ideas_digest explains when daily_status_email is active and allows FORCE=1 to override" do
    user = User.create!(email: "daily-status-user@example.com", clerk_user_id: "daily_status_rake", first_name: "Kent")
    workspace = user.ensure_personal_workspace!
    christmas = workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    christmas.holiday_users.create!(user: user, role: "owner", daily_status_email: true)
    dad = workspace.people.create!(name: "Dad", user: user)
    christmas.gifts.create!(name: "Skillet", gift_status: gift_statuses(:idea), recipients: [ dad ])

    ENV["DRY_RUN"] = nil
    ENV["FORCE"] = nil
    _out, err = capture_io do
      assert_raises(SystemExit) { @rake["emails:send_morning_ideas_digest"].invoke("daily-status-user@example.com") }
    end
    assert_includes err, "per-list daily status email is already active"
    assert_empty ActionMailer::Base.deliveries

    ENV["FORCE"] = "1"
    @rake["emails:send_morning_ideas_digest"].reenable
    output = capture_io { @rake["emails:send_morning_ideas_digest"].invoke("daily-status-user@example.com") }.first
    assert_equal 1, ActionMailer::Base.deliveries.size
    assert_includes output, "Sent 1 morning ideas digest email to daily-status-user@example.com"
  end

  test "emails:send_last_year_recipients matches email case-insensitively and exits non-zero when 0 emails are sent" do
    user = User.create!(email: "case-ly@example.com", clerk_user_id: "case_test_ly", first_name: "Kent")
    workspace = user.ensure_personal_workspace!
    christmas_2025 = workspace.holidays.create!(name: "Christmas 2025", date: Date.new(2025, 12, 25), archived: true)
    christmas_2025.holiday_users.create!(user: user, role: "owner")
    christmas_2026 = workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    christmas_2026.holiday_users.create!(user: user, role: "owner")
    aunt = workspace.people.create!(name: "Aunt Linda", user: user)
    christmas_2025.gifts.create!(name: "Gloves", gift_status: gift_statuses(:done), recipients: [ aunt ])

    ENV["DRY_RUN"] = nil
    ENV["FORCE"] = nil
    output = capture_io { @rake["emails:send_last_year_recipients"].invoke("CASE-LY@EXAMPLE.COM") }.first

    assert_equal 1, ActionMailer::Base.deliveries.size
    assert_includes output, "Sent 1 last-year recipients email(s) to case-ly@example.com."

    @rake["emails:send_last_year_recipients"].reenable
    _out, err = capture_io do
      assert_raises(SystemExit) { @rake["emails:send_last_year_recipients"].invoke("CASE-LY@EXAMPLE.COM") }
    end
    assert_includes err, "Sent 0 last-year recipients emails to case-ly@example.com: already sent this season"
  end
end
