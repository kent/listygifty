require "test_helper"

class MatchArrangementTest < ActiveSupport::TestCase
  test "belongs to holiday" do
    arrangement = match_arrangements(:one)
    assert_equal holidays(:christmas), arrangement.holiday
  end

  test "has many match_slots" do
    arrangement = match_arrangements(:one)
    assert_equal 2, arrangement.match_slots.count
  end

  test "allows a board as wide as a big family" do
    arrangement = MatchArrangement.new(
      holiday: holidays(:christmas),
      person_ids: (1..MatchArrangement::MAX_PEOPLE).to_a
    )
    # Only checking person_ids validation
    arrangement.valid?
    assert_not arrangement.errors[:person_ids].any?
  end

  test "refuses more people than the board holds" do
    arrangement = MatchArrangement.new(
      holiday: holidays(:christmas),
      person_ids: (1..MatchArrangement::MAX_PEOPLE + 1).to_a
    )
    assert_not arrangement.valid?
    assert_includes arrangement.errors[:person_ids], "cannot exceed #{MatchArrangement::MAX_PEOPLE} people"
  end

  test "starts with no sections" do
    assert_equal [], MatchArrangement.new.sections
    assert_equal [], match_arrangements(:one).sections
  end

  test "accepts titled sections on different rows" do
    arrangement = match_arrangements(:one)
    arrangement.sections = [
      { "id" => "a", "title" => "From Nana", "row_index" => 4 },
      { "id" => "b", "title" => "", "row_index" => 9 }
    ]
    assert arrangement.valid?, arrangement.errors.full_messages.to_sentence
  end

  test "refuses a section without an id, a title or a row" do
    arrangement = match_arrangements(:one)
    [
      { "title" => "From Nana", "row_index" => 4 },
      { "id" => "a", "row_index" => 4 },
      { "id" => "a", "title" => "From Nana" },
      { "id" => "a", "title" => "From Nana", "row_index" => -1 },
      { "id" => "a", "title" => "From Nana", "row_index" => "4" },
      { "id" => "a", "title" => "x" * (MatchArrangement::MAX_SECTION_TITLE_LENGTH + 1), "row_index" => 4 },
      "From Nana"
    ].each do |section|
      arrangement.sections = [ section ]
      assert_not arrangement.valid?, "accepted #{section.inspect}"
      assert_includes arrangement.errors[:sections], "must include id, title, row_index"
    end
  end

  test "refuses two sections on the same row" do
    arrangement = match_arrangements(:one)
    arrangement.sections = [
      { "id" => "a", "title" => "From Nana", "row_index" => 4 },
      { "id" => "b", "title" => "From Grandma", "row_index" => 4 }
    ]
    assert_not arrangement.valid?
    assert_includes arrangement.errors[:sections], "cannot share a row"
  end

  test "refuses more sections than the board holds" do
    arrangement = match_arrangements(:one)
    arrangement.sections = (0..MatchArrangement::MAX_SECTIONS).map do |row|
      { "id" => "s#{row}", "title" => "Section #{row}", "row_index" => row }
    end
    assert_not arrangement.valid?
    assert_includes arrangement.errors[:sections], "cannot exceed #{MatchArrangement::MAX_SECTIONS} sections"
  end

  test "destroys slots when destroyed" do
    arrangement = match_arrangements(:one)
    slot_count = arrangement.match_slots.count

    assert_difference("MatchSlot.count", -slot_count) do
      arrangement.destroy
    end
  end
end
