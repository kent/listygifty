class GiftStatus < ApplicationRecord
  has_many :gifts, dependent: :restrict_with_error

  validates :name, presence: true, uniqueness: true
  validates :position, presence: true

  # Statuses are free text ordered by position (seeded: Idea=1, Purchased=2,
  # In Transit=3, Delivered=4, Done=5). A status counts as "bought" when its
  # name indicates a purchase or later stage (bought, purchased, ordered,
  # shipped, in transit, delivered, wrapped, given, done, complete), or when
  # its name is unrecognized and its position is past the initial idea step.
  BOUGHT_NAME_PATTERN = /bought|purchased|ordered|transit|shipped|shipping|delivered|arrived|wrapped|given|done|complete/i
  UNBOUGHT_NAME_PATTERN = /idea|thinking|maybe|to ?do|to buy|wishlist|wish list|brainstorm|considering|planned|unbought/i

  # NOTE: Explicitly use `by_position` scope where ordering is needed
  # Avoid default_scope as it causes unexpected behavior in joins/associations
  scope :by_position, -> { order(:position) }

  def bought?(min_position: nil)
    status_name = name.to_s
    return true if status_name.match?(BOUGHT_NAME_PATTERN)
    return false if status_name.match?(UNBOUGHT_NAME_PATTERN)

    lowest = min_position || self.class.minimum(:position)
    lowest.present? && position.present? && position > lowest
  end

  def self.bought_ids
    statuses = by_position.to_a
    min_position = statuses.first&.position
    statuses.select { |status| status.bought?(min_position: min_position) }.map(&:id)
  end

  # Use the same completion rule as the shared web/mobile summaries.
  def self.completed_ids
    statuses = by_position.to_a
    completed = if statuses.length > 1
      statuses.select { |status| status.position == statuses.last.position }
    else
      statuses.select { |status| status.name.match?(/complete|delivered|done|received|shipped|wrapped/i) }
    end
    completed.map(&:id)
  end
end
