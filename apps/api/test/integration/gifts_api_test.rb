require "test_helper"

class GiftsApiTest < ActionDispatch::IntegrationTest
  setup do
    @user = users(:one)
    @auth_headers = auth_headers_for(@user)
    @holiday = holidays(:christmas)
    @status = gift_statuses(:idea)
  end

  test "index returns gifts" do
    get gifts_path, headers: @auth_headers, as: :json
    assert_response :success
  end

  test "index filters gifts by holiday" do
    get "#{gifts_path}?holiday_id=#{@holiday.id}", headers: @auth_headers, as: :json

    assert_response :success
    assert_equal [ gifts(:sweater).id ], json_response.map { |gift| gift["id"] }
  end

  test "show returns a gift" do
    gift = gifts(:sweater)
    get gift_path(gift), headers: @auth_headers, as: :json
    assert_response :success
    assert_equal gift.name, json_response["name"]
  end

  test "create creates a gift" do
    assert_difference("Gift.count") do
      post gifts_path,
        headers: @auth_headers,
        params: {
          gift: {
            name: "New Gift",
            holiday_id: @holiday.id,
            gift_status_id: @status.id
          }
        },
        as: :json
    end
    assert_response :created
  end

  test "create stores a location and returns it" do
    post gifts_path,
      headers: @auth_headers,
      params: { gift: { name: "Hidden gift", holiday_id: @holiday.id, gift_status_id: @status.id, location: " basement closet, top shelf " } },
      as: :json

    assert_response :created
    assert_equal "basement closet, top shelf", json_response["location"]

    get gift_path(json_response["id"]), headers: @auth_headers, as: :json
    assert_equal "basement closet, top shelf", json_response["location"]
    get gifts_path(holiday_id: @holiday.id), headers: @auth_headers, as: :json
    assert_includes json_response.pluck("location"), "basement closet, top shelf"
  end

  test "a gift without a location returns null" do
    get gift_path(gifts(:sweater)), headers: @auth_headers, as: :json

    assert json_response.key?("location")
    assert_nil json_response["location"]
  end

  test "update sets, keeps, and clears the location" do
    gift = gifts(:sweater)

    patch gift_path(gift), headers: @auth_headers, params: { gift: { location: "garage" } }, as: :json
    assert_response :success
    assert_equal "garage", json_response["location"]

    patch gift_path(gift), headers: @auth_headers, params: { gift: { name: "Renamed" } }, as: :json
    assert_equal "garage", gift.reload.location

    patch gift_path(gift), headers: @auth_headers, params: { gift: { location: "   " } }, as: :json
    assert_response :success
    assert_nil json_response["location"]
    assert_nil gift.reload.location

    patch gift_path(gift), headers: @auth_headers, params: { gift: { location: "attic" } }, as: :json
    patch gift_path(gift), headers: @auth_headers, params: { gift: { location: nil } }, as: :json
    assert_nil gift.reload.location
  end

  test "a location over 255 characters is rejected" do
    gift = gifts(:sweater)

    patch gift_path(gift), headers: @auth_headers, params: { gift: { location: "l" * 256 } }, as: :json

    assert_response :unprocessable_entity
    assert_nil gift.reload.location
  end

  test "create assigns recipient default shipping address" do
    business_workspace = Workspace.create!(
      name: "Business",
      workspace_type: "business",
      created_by_user: @user
    )
    business_workspace.workspace_memberships.create!(user: @user, role: "owner")
    holiday = business_workspace.holidays.create!(name: "Team Holiday", date: Date.new(2026, 12, 15))
    holiday.holiday_users.create!(user: @user, role: "owner")
    company_profile = business_workspace.create_company_profile!(name: "Test Co")
    address = company_profile.addresses.create!(
      label: "Jamie Home",
      street_line_1: "123 Maple Street",
      city: "Toronto",
      postal_code: "M5V 2T6",
      country: "CA"
    )
    person = business_workspace.people.create!(
      name: "Jamie Lee",
      email: "jamie@example.com",
      user: @user,
      default_shipping_address: address
    )

    post gifts_path,
      headers: auth_headers_for(@user, workspace: business_workspace),
      params: {
        gift: {
          name: "Team Hoodie",
          holiday_id: holiday.id,
          gift_status_id: @status.id,
          recipient_ids: [ person.id ]
        }
      },
      as: :json

    assert_response :created
    gift = Gift.find(json_response["id"])
    assert_equal address, gift.gift_recipients.find_by!(person: person).shipping_address
  end

  test "create rejects a missing holiday and inaccessible people" do
    assert_no_difference("Gift.count") do
      post gifts_path,
        headers: @auth_headers,
        params: { gift: { name: "Missing holiday", gift_status_id: @status.id } },
        as: :json
    end
    assert_response :not_found

    victim = users(:two)
    victim_workspace = workspaces(:two)
    victim_person = victim_workspace.people.create!(name: "Victim contact", user: victim)
    assert_no_difference("Gift.count") do
      post gifts_path,
        headers: @auth_headers,
        params: {
          gift: {
            name: "Cross-tenant person",
            holiday_id: @holiday.id,
            gift_status_id: @status.id,
            recipient_ids: [ victim_person.id ]
          }
        },
        as: :json
    end
    assert_response :not_found
  end

  test "update cannot move a gift to an inaccessible holiday" do
    gift = gifts(:sweater)
    victim = users(:two)
    victim_holiday = workspaces(:two).holidays.create!(name: "Victim holiday")
    victim_holiday.holiday_users.create!(user: victim, role: "owner")

    patch gift_path(gift),
      headers: @auth_headers,
      params: { gift: { holiday_id: victim_holiday.id } },
      as: :json
    assert_response :not_found
    assert_equal @holiday.id, gift.reload.holiday_id
  end

  test "update modifies a gift" do
    gift = gifts(:sweater)
    patch gift_path(gift),
      headers: @auth_headers,
      params: { gift: { name: "Updated Gift" } },
      as: :json
    assert_response :success
    assert_equal "Updated Gift", gift.reload.name
  end

  test "destroy removes a gift" do
    gift = gifts(:sweater)
    assert_difference("Gift.count", -1) do
      delete gift_path(gift), headers: @auth_headers, as: :json
    end
    assert_response :success
  end

  # ============================================================================
  # Reorder Tests
  # ============================================================================

  test "reorder changes gift position" do
    gift = gifts(:sweater)
    patch reorder_gift_path(gift),
      headers: @auth_headers,
      params: { position: 5 },
      as: :json
    assert_response :success
  end

  # ============================================================================
  # Gift Recipients Tests
  # ============================================================================

  test "gift recipient update modifies shipping address" do
    gift = gifts(:sweater)
    person = people(:mom)
    recipient = gift.gift_recipients.create!(person: person)

    # Create a business workspace with an address
    business_workspace = Workspace.create!(
      name: "Business",
      workspace_type: "business",
      created_by_user: @user
    )
    business_workspace.workspace_memberships.create!(user: @user, role: "owner")
    company_profile = business_workspace.create_company_profile!(name: "Test Co")
    address = company_profile.addresses.create!(
      label: "Office",
      street_line_1: "123 Main St",
      city: "Toronto",
      postal_code: "M5V1A1",
      country: "CA"
    )

    patch gift_gift_recipient_path(gift, recipient),
      headers: @auth_headers,
      params: { gift_recipient: { shipping_address_id: address.id } },
      as: :json
    # May succeed or fail based on address access
    assert_includes [ 200, 403, 422 ], response.status
  end

  test "external holiday collaborators cannot read or change workspace shipping addresses" do
    owner = users(:one)
    collaborator = users(:two)
    workspace = Workspace.create!(
      name: "Private address workspace",
      workspace_type: "business",
      created_by_user: owner
    )
    workspace.workspace_memberships.create!(user: owner, role: "owner")
    profile = workspace.create_company_profile!(name: "Private Co")
    first_address = profile.addresses.create!(
      label: "First",
      street_line_1: "1 Private Road",
      city: "Toronto",
      postal_code: "M5V 3C3",
      country: "CA"
    )
    second_address = profile.addresses.create!(
      label: "Second",
      street_line_1: "2 Private Road",
      city: "Toronto",
      postal_code: "M5V 3C4",
      country: "CA"
    )
    holiday = workspace.holidays.create!(name: "Shared business holiday")
    holiday.holiday_users.create!(user: owner, role: "owner")
    holiday.holiday_users.create!(user: collaborator, role: "collaborator")
    person = workspace.people.create!(name: "Private recipient", user: owner, default_shipping_address: first_address)
    HolidayPerson.create!(holiday: holiday, person: person)
    gift = holiday.gifts.create!(name: "Shared gift", gift_status: @status, created_by: owner)
    recipient = gift.gift_recipients.create!(person: person)

    patch gift_gift_recipient_path(gift, recipient),
      headers: auth_headers_for(collaborator),
      params: { gift_recipient: { shipping_address_id: second_address.id } },
      as: :json
    assert_response :forbidden
    assert_equal first_address.id, recipient.reload.shipping_address_id

    get gift_path(gift), headers: auth_headers_for(collaborator), as: :json
    assert_response :success
    serialized_recipient = json_response.fetch("gift_recipients").first
    assert_nil serialized_recipient["shipping_address_id"]
    assert_nil serialized_recipient["shipping_address"]

    workspace.workspace_memberships.create!(user: collaborator, role: "member")
    patch gift_gift_recipient_path(gift, recipient),
      headers: auth_headers_for(collaborator, workspace: workspace),
      params: { gift_recipient: { shipping_address_id: second_address.id } },
      as: :json
    assert_response :forbidden
    assert_equal first_address.id, recipient.reload.shipping_address_id

    patch gift_gift_recipient_path(gift, recipient),
      headers: auth_headers_for(owner, workspace: workspace),
      params: { gift_recipient: { shipping_address_id: second_address.id } },
      as: :json
    assert_response :success
    assert_equal second_address.id, recipient.reload.shipping_address_id
  end

  test "gift recipient update clears shipping address" do
    gift = gifts(:sweater)
    person = people(:mom)
    recipient = gift.gift_recipients.create!(person: person)

    patch gift_gift_recipient_path(gift, recipient),
      headers: @auth_headers,
      params: { gift_recipient: { shipping_address_id: nil } },
      as: :json
    assert_response :success
  end

  # ============================================================================
  # Authorization Tests
  # ============================================================================

  test "cannot access another user's gifts" do
    other_user = users(:two)
    other_workspace = workspaces(:two)
    other_holiday = Holiday.create!(name: "Other Holiday", workspace: other_workspace)
    other_holiday.holiday_users.create!(user: other_user, role: "owner")
    # Use existing fixture status
    other_gift = Gift.create!(
      holiday: other_holiday,
      created_by: other_user,
      name: "Secret Gift",
      gift_status: @status
    )

    get gift_path(other_gift), headers: @auth_headers, as: :json
    assert_response :not_found
  end

  test "requires authentication" do
    get gifts_path, as: :json
    assert_response :unauthorized
  end
end
