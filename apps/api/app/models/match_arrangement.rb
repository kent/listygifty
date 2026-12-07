class MatchArrangement < ApplicationRecord
  belongs_to :holiday
  has_many :match_slots, dependent: :destroy

  attribute :groupings, default: []
  attribute :sections, default: []

  validates :holiday, presence: true
  validate :person_ids_limit
  validate :groupings_format
  validate :sections_format

  # One column per person. A family's board covers its own children plus the
  # nieces, nephews and godchildren it buys for.
  MAX_PEOPLE = 24
  MAX_SECTIONS = 20
  MAX_SECTION_TITLE_LENGTH = 60

  private

  def person_ids_limit
    if person_ids.length > MAX_PEOPLE
      errors.add(:person_ids, "cannot exceed #{MAX_PEOPLE} people")
    end
  end

  def groupings_format
    return if groupings.blank?

    unless groupings.is_a?(Array)
      errors.add(:groupings, "must be an array")
      return
    end

    groupings.each do |group|
      unless group.is_a?(Hash) && group["id"].present? && group["person_id"].present? && group["gift_ids"].is_a?(Array)
        errors.add(:groupings, "must include id, person_id, gift_ids")
        break
      end
    end
  end

  def sections_format
    return if sections.blank?

    unless sections.is_a?(Array)
      errors.add(:sections, "must be an array")
      return
    end

    if sections.length > MAX_SECTIONS
      errors.add(:sections, "cannot exceed #{MAX_SECTIONS} sections")
      return
    end

    unless sections.all? { |section| valid_section?(section) }
      errors.add(:sections, "must include id, title, row_index")
      return
    end

    rows = sections.map { |section| section["row_index"] }
    errors.add(:sections, "cannot share a row") if rows.uniq.length != rows.length
  end

  def valid_section?(section)
    section.is_a?(Hash) &&
      section["id"].present? &&
      section["title"].is_a?(String) &&
      section["title"].length <= MAX_SECTION_TITLE_LENGTH &&
      section["row_index"].is_a?(Integer) &&
      section["row_index"] >= 0
  end
end
