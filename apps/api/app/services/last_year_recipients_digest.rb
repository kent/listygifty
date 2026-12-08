# Compares each of a user's upcoming active gift lists against last year's
# equivalent list(s) to find people who received a bought gift last year but
# have no gift or idea at all on this year's list.
#
# Holiday matching rules:
# - Holidays have no separate `type` or `year` column, so we normalize the name
#   by stripping 4-digit years (e.g. "Christmas 2026" -> "christmas",
#   "2025 Family Christmas" -> "family christmas"), collapsing whitespace, and
#   lowercasing.
# - A holiday's year comes from `holiday.date.year`, falling back to any
#   4-digit year in `holiday.name` when `date` is nil.
# - Last year's list(s) are any non-template holidays the user belongs to
#   (including archived and completed lists) whose normalized name matches and
#   whose year is `current_holiday.date.year - 1`.
class LastYearRecipientsDigest
  WINDOW_DAYS = 45
  YEAR_PATTERN = /\b((?:19|20)\d{2})\b/

  MissingPerson = Data.define(:person, :last_year_gifts)
  HolidayComparison = Data.define(:holiday, :last_year_holidays, :days_until, :missing_people)

  def self.for_user(user, on: Date.current)
    new(user, on: on).comparisons
  end

  def self.normalize_holiday_name(name)
    name.to_s
        .gsub(YEAR_PATTERN, " ")
        .gsub(/[^[:alnum:]\s]/, " ")
        .squish
        .downcase
  end

  def self.holiday_year(holiday)
    return holiday.date.year if holiday.date.present?

    match = holiday.name.to_s.match(YEAR_PATTERN)
    match[1].to_i if match
  end

  def initialize(user, on: Date.current)
    @user = user
    @on = on
  end

  def comparisons
    current_holidays = upcoming_holidays.to_a
    return [] if current_holidays.empty?

    bought_status_ids = GiftStatus.bought_ids.to_set
    all_holidays = @user.holidays.user_holidays.includes(gifts: [ :recipients ]).to_a

    current_holidays.filter_map do |holiday|
      last_year = matching_last_year_holidays(holiday, all_holidays)
      next if last_year.empty?

      missing = missing_people_for(holiday, last_year, bought_status_ids)
      next if missing.empty?

      HolidayComparison.new(
        holiday: holiday,
        last_year_holidays: last_year,
        days_until: (holiday.date - @on).to_i,
        missing_people: missing
      )
    end
  end

  private

  def upcoming_holidays
    @user.holidays
         .where(is_template: false, archived: false, completed: false)
         .where(date: @on..(@on + WINDOW_DAYS))
         .includes(gifts: [ :recipients ])
         .order(:date, :id)
  end

  def matching_last_year_holidays(current_holiday, candidates)
    base_name = self.class.normalize_holiday_name(current_holiday.name)
    return [] if base_name.blank?

    target_year = current_holiday.date.year - 1

    candidates.select do |candidate|
      next false if candidate.id == current_holiday.id

      self.class.holiday_year(candidate) == target_year &&
        self.class.normalize_holiday_name(candidate.name) == base_name
    end
  end

  def missing_people_for(current_holiday, last_year_holidays, bought_status_ids)
    current_recipient_ids = Set.new
    current_recipient_names = Set.new

    current_holiday.gifts.each do |gift|
      gift.recipients.each do |person|
        current_recipient_ids.add(person.id)
        normalized = normalize_person_name(person.name)
        current_recipient_names.add(normalized) if normalized.present?
      end
    end

    gifts_by_person = Hash.new { |hash, person| hash[person] = [] }

    last_year_holidays.each do |prior_holiday|
      prior_holiday.gifts.sort_by { |gift| [ gift.position, gift.id ] }.each do |gift|
        next unless bought_status_ids.include?(gift.gift_status_id)

        gift.recipients.each do |person|
          next if current_recipient_ids.include?(person.id)
          next if current_recipient_names.include?(normalize_person_name(person.name))

          gifts_by_person[person] << gift
        end
      end
    end

    gifts_by_person
      .sort_by { |person, _| [ person.name.to_s.downcase, person.id ] }
      .map { |person, gifts| MissingPerson.new(person: person, last_year_gifts: gifts) }
  end

  def normalize_person_name(name)
    name.to_s.squish.downcase
  end
end
