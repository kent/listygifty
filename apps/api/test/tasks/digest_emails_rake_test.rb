require "test_helper"
require "rake"

class DigestEmailsRakeTest < ActiveSupport::TestCase
  setup do
    @rake = Rake::Application.new
    Rake.application = @rake
    Rake::Task.define_task(:environment)
    load Rails.root.join("lib/tasks/digest_emails.rake")
    ActionMailer::Base.deliveries.clear
    @original_dry_run = ENV["DRY_RUN"]
  end

  teardown do
    ENV["DRY_RUN"] = @original_dry_run
    ActionMailer::Base.deliveries.clear
  end

  test "emails:send_samples delivers both preview emails to a single recipient and prints a summary" do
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
end
