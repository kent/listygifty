class AddLocationToGifts < ActiveRecord::Migration[8.1]
  def change
    add_column :gifts, :location, :string, limit: 255
  end
end
