# Finds every person on a user's upcoming active gift lists who has at least
# one gift idea, but nothing in a bought (or later) status yet.
class MorningIdeasDigest
  WINDOW_DAYS = 45

  PersonEntry = Data.define(:person, :ideas)
  HolidayEntry = Data.define(:holiday, :days_until, :people)

  def self.for_user(user, on: Date.current, include_daily_status_lists: false)
    new(user, on: on, include_daily_status_lists: include_daily_status_lists).entries
  end

  def initialize(user, on: Date.current, include_daily_status_lists: false)
    @user = user
    @on = on
    @include_daily_status_lists = include_daily_status_lists
  end

  def entries
    bought_status_ids = GiftStatus.bought_ids.to_set

    upcoming_holidays.filter_map do |holiday|
      people = unbought_people_for(holiday, bought_status_ids)
      next if people.empty?

      HolidayEntry.new(
        holiday: holiday,
        days_until: (holiday.date - @on).to_i,
        people: people
      )
    end
  end

  private

  def upcoming_holidays
    scope = @user.holidays
                 .where(is_template: false, archived: false, completed: false)
                 .where(date: @on..(@on + WINDOW_DAYS))

    unless @include_daily_status_lists
      # Avoid duplicating the per-list daily status email when it is already active for this list.
      daily_status_lists = @user.holiday_users.sending_daily_status(@on).select(:holiday_id)
      scope = scope.where.not(id: daily_status_lists)
    end

    scope.includes(gifts: [ :recipients ]).order(:date, :id)
  end

  def unbought_people_for(holiday, bought_status_ids)
    bought_person_ids = Set.new
    ideas_by_person = Hash.new { |hash, person| hash[person] = [] }

    holiday.gifts.sort_by { |gift| [ gift.position, gift.id ] }.each do |gift|
      if bought_status_ids.include?(gift.gift_status_id)
        gift.recipients.each { |person| bought_person_ids.add(person.id) }
      else
        gift.recipients.each { |person| ideas_by_person[person] << gift }
      end
    end

    ideas_by_person
      .reject { |person, _| bought_person_ids.include?(person.id) }
      .sort_by { |person, _| [ person.name.to_s.downcase, person.id ] }
      .map { |person, ideas| PersonEntry.new(person: person, ideas: ideas) }
  end
end
