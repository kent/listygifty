class AddSectionsToMatchArrangements < ActiveRecord::Migration[8.1]
  def change
    # Titled dividers on the matching canvas, e.g. "From Nana". Each one sits
    # above the row at its row_index: [{ "id", "title", "row_index" }].
    add_column :match_arrangements, :sections, :jsonb, default: [], null: false
  end
end
