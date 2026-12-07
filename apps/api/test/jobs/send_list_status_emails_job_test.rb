require "test_helper"

class SendListStatusEmailsJobTest < ActiveSupport::TestCase
  setup do
    travel_to toronto(2026, 12, 7)
    @owner = User.create!(email: "list-owner@example.com", clerk_user_id: "list_owner", first_name: "Olive")
    @partner = User.create!(email: "list-partner@example.com", clerk_user_id: "list_partner", first_name: "Piper")
    @workspace = @owner.ensure_personal_workspace!
    @holiday = @workspace.holidays.create!(name: "Christmas 2026", date: Date.new(2026, 12, 25))
    @membership = @holiday.holiday_users.create!(user: @owner, role: "owner", daily_status_email: true)
    @holiday.holiday_users.create!(user: @partner, role: "collaborator")

    @emma, @jack, @josh, @santa = %w[Emma Jack Josh Santa].map do |name|
      @workspace.people.create!(name: name, user: @owner)
    end
    ActionMailer::Base.deliveries.clear
  end

  teardown do
    ActionMailer::Base.deliveries.clear
  end

  test "20 days out it starts, leading with what's left to buy" do
    stock_the_list
    travel_to toronto(2026, 12, 4)
    SendListStatusEmailsJob.perform_now
    assert_empty ActionMailer::Base.deliveries, "Sent 21 days out"

    travel_to toronto(2026, 12, 5)
    SendListStatusEmailsJob.perform_now

    mail = ActionMailer::Base.deliveries.sole
    assert_equal [ @owner.email ], mail.to
    assert_equal "🎁 Christmas 2026: 1 to buy, 2 ideas, 2 waiting to ship", mail.subject

    text = mail.text_part.decoded
    assert_includes text, "20 days to go. Time to finish buying."
    assert_includes text, "1 to buy, 2 ideas, 2 waiting to ship · 2 of 7 gifts have arrived"
    assert_equal [ "LEFT TO BUY · 1", "IDEAS · 2", "WAITING TO SHIP · 2" ], headings(text)
    assert_match(/LEFT TO BUY · 1.*Josh\n• Paint set\n/m, text)
    assert_match(/IDEAS · 2.*Emma\n• Walkie talkies · from Santa\n\nNo one yet\n• Go kart\n/m, text)
    assert_match(/WAITING TO SHIP · 2.*Emma\n• Ugg boots \[Purchased\]\n\nJack\n• Massage gun \[In Transit\]\n/m, text)
    [ "Bird puzzle", "Socks", "Furnace room" ].each { |hidden| assert_not_includes text, hidden }

    document = Nokogiri::HTML(mail.html_part.decoded)
    assert_equal [ "Left to buy · 1", "Ideas · 2", "Waiting to ship · 2" ], document.css(".section-title").map(&:text)
    assert_equal [ "Purchased", "In Transit" ], document.css(".gift-status").map(&:text)
    boots = @holiday.gifts.find_by!(name: "Ugg boots")
    assert_equal "https://listygifty.com/holidays/#{@holiday.id}?gift=#{boots.id}", document.at_css(".gift-name a:contains('Ugg boots')")["href"]

    delivery = @owner.email_deliveries.sent.sole
    assert_equal "list_status", delivery.kind
    assert_equal @holiday, delivery.holiday
    assert_equal({ "phase" => "buying", "counts" => { "to_buy" => 1, "ideas" => 2, "waiting" => 2 } }, delivery.metadata)
  end

  test "two weeks out it leads with what hasn't arrived" do
    stock_the_list
    travel_to toronto(2026, 12, 10)
    SendListStatusEmailsJob.perform_now
    assert_includes ActionMailer::Base.deliveries.sole.text_part.decoded, "15 days to go. Time to finish buying."

    travel_to toronto(2026, 12, 11)
    SendListStatusEmailsJob.perform_now

    mail = ActionMailer::Base.deliveries.last
    assert_equal "🎁 Christmas 2026: 2 waiting to ship, 1 to buy, 2 ideas", mail.subject
    text = mail.text_part.decoded
    assert_includes text, "14 days to go. Check that everything bought is on its way."
    assert_equal [ "WAITING TO SHIP · 2", "LEFT TO BUY · 1", "IDEAS · 2" ], headings(text)
    assert_not_includes text, "Bird puzzle"
  end

  test "in the last six days it leads with what still needs wrapping" do
    stock_the_list
    travel_to toronto(2026, 12, 18)
    SendListStatusEmailsJob.perform_now
    assert_includes ActionMailer::Base.deliveries.sole.text_part.decoded, "7 days to go. Check that everything bought is on its way."

    travel_to toronto(2026, 12, 19)
    SendListStatusEmailsJob.perform_now

    mail = ActionMailer::Base.deliveries.last
    assert_equal "🎁 Christmas 2026: 1 to wrap, 2 waiting to ship, 1 to buy, 2 ideas", mail.subject
    text = mail.text_part.decoded
    assert_includes text, "6 days to go. Time to get everything wrapped."
    assert_includes text, "1 of 7 gifts wrapped"
    assert_equal [ "TO WRAP · 1", "WAITING TO SHIP · 2", "LEFT TO BUY · 1", "IDEAS · 2" ], headings(text)
    assert_match(/TO WRAP · 1.*Jack\n• Bird puzzle\n/m, text)
    assert_not_includes text, "Socks"
    # Where a gift is hidden never goes out by email.
    [ mail.text_part.decoded, mail.html_part.decoded ].each { |body| assert_not_includes body, "Furnace room" }

    travel_to toronto(2026, 12, 25)
    SendListStatusEmailsJob.perform_now
    assert_includes ActionMailer::Base.deliveries.last.text_part.decoded, "Today's the day. Time to get everything wrapped."

    travel_to toronto(2026, 12, 26)
    assert_no_difference -> { ActionMailer::Base.deliveries.size } do
      SendListStatusEmailsJob.perform_now
    end
  end

  test "goes to each member who turned it on, once a day" do
    gift("Paint set", :idea, to: @josh)

    SendListStatusEmailsJob.perform_now
    assert_equal [ @owner.email ], ActionMailer::Base.deliveries.flat_map(&:to)

    @holiday.holiday_users.find_by!(user: @partner).update!(daily_status_email: true)
    SendListStatusEmailsJob.perform_now
    assert_equal [ @owner.email, @partner.email ], ActionMailer::Base.deliveries.flat_map(&:to)

    travel 1.day
    SendListStatusEmailsJob.perform_now
    assert_equal 4, ActionMailer::Base.deliveries.size
    assert_includes ActionMailer::Base.deliveries.last.text_part.decoded, "17 days to go"
  end

  test "says nothing when there's nothing to sort out" do
    gift("Bird puzzle", :delivered, to: @jack)
    gift("Socks", :done, to: @emma)

    SendListStatusEmailsJob.perform_now
    assert_empty ActionMailer::Base.deliveries, "Asked for wrapping 18 days out"

    travel_to toronto(2026, 12, 20)
    SendListStatusEmailsJob.perform_now
    assert_equal "🎁 Christmas 2026: 1 to wrap", ActionMailer::Base.deliveries.sole.subject

    @holiday.gifts.find_by!(name: "Bird puzzle").update!(gift_status: GiftStatus.create!(name: "Wrapped", position: 5))
    travel 1.day
    SendListStatusEmailsJob.perform_now
    assert_equal 1, ActionMailer::Base.deliveries.size
  end

  test "stops for lists that are archived or complete" do
    gift("Paint set", :idea, to: @josh)

    [ { archived: true }, { completed: true } ].each do |change|
      @holiday.update!({ archived: false, completed: false }.merge(change))
      SendListStatusEmailsJob.perform_now
      assert_empty ActionMailer::Base.deliveries, "Sent for a list with #{change}"
    end
  end

  test "a list with no date sends what's left to buy with no countdown" do
    stock_the_list
    @holiday.update!(date: nil)

    SendListStatusEmailsJob.perform_now

    text = ActionMailer::Base.deliveries.sole.text_part.decoded
    assert_equal [ "LEFT TO BUY · 1", "IDEAS · 2", "WAITING TO SHIP · 2" ], headings(text)
    assert_not_includes text, "to go"
    assert_not_includes text, "last 20 days"
  end

  test "is off until a member turns it on" do
    @membership.update!(daily_status_email: false)
    gift("Paint set", :idea, to: @josh)

    SendListStatusEmailsJob.perform_now

    assert_empty ActionMailer::Base.deliveries
  end

  test "a gift for several people is left to buy only while none of them has anything" do
    table = gift("Air hockey table", :idea, to: [ @jack, @emma ])

    assert_equal [ table ], GiftListStatus.new(@holiday).to_buy

    gift("Ugg boots", :delivered, to: @emma)

    status = GiftListStatus.new(@holiday)
    assert_empty status.to_buy
    assert_equal [ table ], status.ideas
    assert_equal [ [ "Emma, Jack", [ table ] ] ], GiftListStatus.by_recipient(status.ideas)
  end

  test "the December reminder leaves out a list while it sends its status daily" do
    gift("Paint set", :idea, to: @josh)

    SendSeasonalRemindersJob.perform_now
    assert_empty owner_mail

    @holiday.update!(date: Date.new(2027, 1, 6))
    SendSeasonalRemindersJob.perform_now
    assert_equal [ "🎁 1 gift still needs attention!" ], owner_mail.map(&:subject)
  end

  private

  def toronto(*date)
    Time.find_zone("America/Toronto").local(*date, 7)
  end

  def headings(text)
    text.scan(/^[A-Z ]+ · \d+$/)
  end

  def owner_mail
    ActionMailer::Base.deliveries.select { |mail| mail.to == [ @owner.email ] }
  end

  # One gift at each step, plus an idea for nobody and an extra idea for Emma.
  def stock_the_list
    gift("Paint set", :idea, to: @josh)
    gift("Walkie talkies", :idea, to: @emma, from: @santa)
    gift("Go kart", :idea)
    gift("Ugg boots", :purchased, to: @emma)
    gift("Massage gun", :in_transit, to: @jack)
    gift("Bird puzzle", :delivered, to: @jack, location: "Furnace room")
    gift("Socks", :done, to: @emma)
  end

  def gift(name, status, to: [], from: [], location: nil)
    @holiday.gifts.create!(name: name, gift_status: gift_statuses(status), recipients: Array(to), givers: Array(from), location: location)
  end
end
