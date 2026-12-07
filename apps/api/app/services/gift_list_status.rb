# What's still open on one gift list on a given day, for the daily status
# email. The email follows the run-up to the list's date: from 20 days out it
# leads with what's left to buy, from two weeks out with what's bought but
# hasn't arrived, and in the last six days with what still needs wrapping.
class GiftListStatus
  STARTS_DAYS_OUT = 20
  DELIVERIES_DAYS_OUT = 14
  WRAPPING_DAYS_OUT = 6

  # Statuses are free text anyone can add, so they're read by name. A status
  # none of these match, such as Delivered, means the gift is here.
  IDEA = /idea|thinking|maybe|to ?do|to buy/i
  WAITING = /purchased|bought|ordered|transit|shipped|shipping/i
  FINISHED = /wrapped|done|given|complete|return/i
  NO_RECIPIENT = "No one yet".freeze

  Section = Struct.new(:key, :title, :hint, :gifts)

  SECTIONS = {
    to_buy: [ "Left to buy", "Nothing is bought yet for these people." ],
    ideas: [ "Ideas", "Extra ideas for people who already have something, and ideas for no one yet." ],
    waiting: [ "Waiting to ship", "Bought, but not here yet." ],
    to_wrap: [ "To wrap", "Here, but not marked Wrapped." ]
  }.freeze

  # The first section is the one the phase is about. Wrapping only comes up
  # once it's time to wrap.
  PHASE_SECTIONS = {
    buying: %i[to_buy ideas waiting],
    deliveries: %i[waiting to_buy ideas],
    wrapping: %i[to_wrap waiting to_buy ideas]
  }.freeze

  attr_reader :holiday, :days_left, :to_buy, :ideas, :waiting, :to_wrap, :finished, :total

  def initialize(holiday, on: Date.current)
    @holiday = holiday
    @days_left = (holiday.date - on).to_i if holiday.date
    gifts = holiday.gifts.by_position.includes(:gift_status, :recipients, :givers).to_a
    @total = gifts.size

    by_stage = gifts.group_by { |gift| stage(gift.gift_status.name.to_s) }
    @waiting = by_stage.fetch(:waiting, [])
    @to_wrap = by_stage.fetch(:here, [])
    @finished = by_stage.fetch(:finished, [])

    # An idea is "left to buy" while nobody it's for has anything bought yet.
    # Any other idea is an extra for someone already covered, or isn't for
    # anyone yet.
    covered = (waiting + to_wrap + finished).flat_map(&:recipient_ids).to_set
    @to_buy, @ideas = by_stage.fetch(:idea, []).partition do |gift|
      gift.recipients.any? && gift.recipient_ids.none? { |id| covered.include?(id) }
    end
  end

  # nil outside the days the email goes out. A list with no date has no
  # run-up, so it stays on buying.
  def phase
    return :buying if days_left.nil?
    return nil unless days_left.between?(0, STARTS_DAYS_OUT)
    return :wrapping if days_left <= WRAPPING_DAYS_OUT

    days_left <= DELIVERIES_DAYS_OUT ? :deliveries : :buying
  end

  # The sections with something in them, most pressing first.
  def sections
    PHASE_SECTIONS.fetch(phase, []).filter_map do |key|
      gifts = public_send(key)
      Section.new(key, *SECTIONS.fetch(key), gifts) if gifts.any?
    end
  end

  def clear?
    sections.empty?
  end

  # Gifts that have arrived, wrapped or not.
  def here_count
    to_wrap.size + finished.size
  end

  # [ "Emma", gifts ] pairs in name order, with gifts for nobody last.
  def self.by_recipient(gifts)
    gifts
      .group_by { |gift| gift.recipients.map(&:name).sort.join(", ").presence || NO_RECIPIENT }
      .sort_by { |name, _| [ name == NO_RECIPIENT ? 1 : 0, name.downcase ] }
  end

  private

  def stage(status_name)
    case status_name
    when IDEA then :idea
    when WAITING then :waiting
    when FINISHED then :finished
    else :here
    end
  end
end
