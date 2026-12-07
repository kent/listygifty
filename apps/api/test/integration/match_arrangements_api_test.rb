require "test_helper"

class MatchArrangementsApiTest < ActionDispatch::IntegrationTest
  setup do
    @user = users(:one)
    @auth_headers = auth_headers_for(@user)
    @holiday = holidays(:christmas)
    @arrangement = match_arrangements(:one)
  end

  test "index returns arrangements" do
    get match_arrangements_path, headers: @auth_headers, as: :json
    assert_response :success
    assert_kind_of Array, json_response
  end

  test "show returns an arrangement with slots" do
    get match_arrangement_path(@arrangement), headers: @auth_headers, as: :json
    assert_response :success
    assert_equal @arrangement.title, json_response["title"]
    assert json_response.key?("slots")
  end

  test "create creates an arrangement" do
    assert_difference("MatchArrangement.count") do
      post match_arrangements_path,
        headers: @auth_headers,
        params: {
          match_arrangement: {
            holiday_id: @holiday.id,
            title: "New Comparison",
            person_ids: [ people(:mom).id, people(:dad).id ]
          }
        },
        as: :json
    end
    assert_response :created
  end

  test "update modifies an arrangement" do
    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { title: "Updated Title" } },
      as: :json
    assert_response :success
    assert_equal "Updated Title", @arrangement.reload.title
  end

  test "update can sync slots" do
    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: {
        match_arrangement: {
          slots: [
            { person_id: people(:mom).id, gift_id: gifts(:sweater).id, row_index: 0 },
            { person_id: people(:dad).id, gift_id: nil, group_key: "group_1", row_index: 0 }
          ]
        }
      },
      as: :json
    assert_response :success
  end

  test "update with an empty slot list clears every row" do
    assert_equal 2, @arrangement.match_slots.count

    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { slots: [] } },
      as: :json

    assert_response :success
    assert_equal [], json_response["slots"]
    assert_equal 0, @arrangement.match_slots.count
  end

  test "update without a slot list leaves the rows alone" do
    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { title: "Renamed" } },
      as: :json

    assert_response :success
    assert_equal 2, @arrangement.match_slots.count
  end

  test "update saves sections and returns them" do
    sections = [
      { id: "kids", title: "From each other", row_index: 3 },
      { id: "nana", title: "From Nana", row_index: 7 }
    ]

    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { sections: sections } },
      as: :json

    assert_response :success
    assert_equal sections.map(&:stringify_keys), json_response["sections"]
    assert_equal sections.map(&:stringify_keys), @arrangement.reload.sections
    assert_equal 2, @arrangement.match_slots.count
  end

  test "update with an empty section list removes every section" do
    @arrangement.update!(sections: [ { "id" => "nana", "title" => "From Nana", "row_index" => 2 } ])

    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { sections: [] } },
      as: :json

    assert_response :success
    assert_equal [], @arrangement.reload.sections
  end

  test "update refuses sections that share a row" do
    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: {
        match_arrangement: {
          sections: [
            { id: "a", title: "From Nana", row_index: 2 },
            { id: "b", title: "From Grandma", row_index: 2 }
          ]
        }
      },
      as: :json

    assert_response :unprocessable_entity
    assert_equal [], @arrangement.reload.sections
  end

  test "update takes more than four people and many rows" do
    person_ids = [ people(:mom).id, people(:dad).id ] + (1..10).to_a
    slots = (0...15).map { |row| { person_id: people(:mom).id, gift_id: gifts(:sweater).id, row_index: row } }

    patch match_arrangement_path(@arrangement),
      headers: @auth_headers,
      params: { match_arrangement: { person_ids: person_ids, slots: slots } },
      as: :json

    assert_response :success
    assert_equal person_ids, json_response["person_ids"]
    assert_equal 15, json_response["slots"].length
  end

  test "create answers with an empty section list" do
    post match_arrangements_path,
      headers: @auth_headers,
      params: { match_arrangement: { holiday_id: @holiday.id, person_ids: [ people(:mom).id ] } },
      as: :json

    assert_response :created
    assert_equal [], json_response["sections"]
  end

  test "destroy removes an arrangement" do
    assert_difference("MatchArrangement.count", -1) do
      delete match_arrangement_path(@arrangement), headers: @auth_headers, as: :json
    end
    assert_response :success
  end

  test "by_holiday returns arrangements for a holiday" do
    get holiday_match_arrangements_path(@holiday), headers: @auth_headers, as: :json
    assert_response :success
    assert_kind_of Array, json_response
  end
end
