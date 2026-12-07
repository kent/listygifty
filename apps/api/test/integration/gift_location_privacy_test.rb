require "test_helper"
require "securerandom"

# A gift's location is where the giver hid it. It follows the rules for the rest
# of a gift's planning details: only members of the gift's list can read it, and
# it never reaches a recipient through an exchange, a wishlist, or an email.
class GiftLocationPrivacyTest < ActionDispatch::IntegrationTest
  SECRET = "behind the winter coats, hall closet".freeze

  setup do
    @giver = create_test_user(email: "giver-#{SecureRandom.hex(4)}@example.com", clerk_id: "user_#{SecureRandom.hex(6)}")
    @recipient = create_test_user(email: "recipient-#{SecureRandom.hex(4)}@example.com", clerk_id: "user_#{SecureRandom.hex(6)}")
    @workspace = @giver.personal_workspace
    @holiday = @workspace.holidays.create!(name: "Birthday", date: 2.months.from_now)
    @holiday.holiday_users.create!(user: @giver, role: "owner")
    @person = @workspace.people.create!(name: "Recipient", user: @giver, email: @recipient.email)
    @gift = Gifts::MutationService.new(@giver).create(
      holiday_id: @holiday.id,
      name: "Telescope",
      location: SECRET,
      recipient_ids: [ @person.id ]
    )
  end

  test "list members can read it and an outsider cannot" do
    get gift_path(@gift), headers: auth_headers_for(@giver), as: :json
    assert_response :success
    assert_equal SECRET, json_response["location"]

    get gift_path(@gift), headers: auth_headers_for(@recipient), as: :json
    assert_response :not_found
    assert_not_includes response.body, SECRET

    get gifts_path, headers: auth_headers_for(@recipient), as: :json
    assert_response :success
    assert_not_includes response.body, SECRET

    get gifts_path(holiday_id: @holiday.id), headers: auth_headers_for(@recipient), as: :json
    assert_not_includes response.body, SECRET

    get person_path(@person, include: "gifts"), headers: auth_headers_for(@recipient), as: :json
    assert_not_includes response.body, SECRET

    get bootstrap_path, headers: auth_headers_for(@recipient), as: :json
    assert_response :success
    assert_not_includes response.body, SECRET
  end

  test "an outsider cannot change or clear it" do
    patch gift_path(@gift), headers: auth_headers_for(@recipient), params: { gift: { location: "" } }, as: :json
    assert_response :not_found
    assert_equal SECRET, @gift.reload.location
  end

  test "the gift's own recipient sees none of it through exchanges, wishlists, or share links" do
    exchange = GiftExchange.create!(user: @giver, workspace: @workspace, name: "Family", status: "inviting")
    giver_participant = exchange.exchange_participants.create!(user: @giver, name: "Giver", email: @giver.email, status: "accepted")
    recipient_participant = exchange.exchange_participants.create!(user: @recipient, name: "Recipient", email: @recipient.email, status: "accepted")
    [ giver_participant, recipient_participant ].each { |participant| participant.wishlist!.wishlist_items.create!(name: "Scarf") }
    exchange.update!(shared_wishlists: true)
    recipient_wishlist = @recipient.default_wishlist!
    recipient_wishlist.ensure_share_link!
    token = recipient_wishlist.share_token

    headers = auth_headers_for(@recipient)
    [
      gift_exchanges_path,
      gift_exchange_path(exchange),
      wishlists_path,
      wishlist_path(recipient_wishlist),
      people_path,
      holidays_path,
      bootstrap_path
    ].each do |path|
      get path, headers: headers, as: :json
      assert_not_includes response.body, SECRET, "#{path} leaked the gift location"
    end

    get "/w/#{token}", as: :json
    assert_response :success
    assert_not_includes response.body, SECRET
  end

  test "emails about the gift never include it" do
    collaborator = create_test_user(email: "helper-#{SecureRandom.hex(4)}@example.com", clerk_id: "user_#{SecureRandom.hex(6)}")
    collaborator.update!(digest_enabled: true, last_digest_sent_at: 2.days.ago)
    @holiday.holiday_users.create!(user: collaborator, role: "collaborator")

    Current.user = @giver
    gift = Gifts::MutationService.new(@giver).create(
      holiday_id: @holiday.id, name: "Board game", location: SECRET, recipient_ids: [ @person.id ]
    )
    Gifts::MutationService.new(@giver).update(gift, location: "#{SECRET}, second shelf")
    Current.reset

    change = GiftChange.find_by!(gift: gift, change_type: "created")
    assert_not_includes change.changes_data.to_json, SECRET
    assert_empty GiftChange.where(gift: gift, change_type: "updated").where("changes_data::text LIKE ?", "%location%")

    messages = [
      DigestMailer.daily_digest(collaborator, { @holiday => [ change ] }),
      RemindersMailer.pending_gifts(@giver, { @holiday => [ gift ] })
    ]
    messages.each do |message|
      message.parts.map { |part| part.body.decoded }.push(message.body.decoded).each do |body|
        assert_not_includes body, "hall closet"
      end
    end
  end

  test "another member of a shared list can read it, like the rest of the gift" do
    collaborator = create_test_user(email: "partner-#{SecureRandom.hex(4)}@example.com", clerk_id: "user_#{SecureRandom.hex(6)}")
    @holiday.holiday_users.create!(user: collaborator, role: "collaborator")

    get gift_path(@gift), headers: auth_headers_for(collaborator), as: :json
    assert_response :success
    assert_equal SECRET, json_response["location"]
  end
end
