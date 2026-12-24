# Sibling mailer to DigestMailer and RemindersMailer for shopping nudges:
# 1. unbought_ideas: daily morning digest of people who have gift ideas but nothing bought.
# 2. last_year_recipients: once-per-season check-in of people bought for last year who are not on this year's list.
class MorningDigestMailer < ApplicationMailer
  MAX_IDEAS_SHOWN = 3
  MAX_LAST_YEAR_GIFTS_SHOWN = 4

  helper_method :countdown_line, :list_url, :person_list_url, :idea_preview, :gift_names_preview

  def unbought_ideas(user, entries, date: Time.current.in_time_zone("America/Toronto").to_date)
    @recipient = user
    @entries = entries
    @total_people = entries.sum { |entry| entry.people.size }
    @frontend_url = ENV.fetch("FRONTEND_URL", "https://listygifty.com")
    @unsubscribe_url = email_preferences_url(user)
    @digest_date = date.strftime("%A, %B %-d")
    @festive = date.month.in?([ 11, 12 ])
    @colors = @festive ? DigestMailer::FESTIVE_COLORS : DigestMailer::CLASSIC_COLORS

    subject = if @total_people == 1
      "🎁 1 person still has ideas with nothing bought"
    else
      "🎁 #{@total_people} people still have ideas with nothing bought"
    end

    mail(to: user.email, subject: subject) do |format|
      format.html { render layout: false }
      format.text { render layout: false }
    end
  end

  def last_year_recipients(user, comparison, date: Time.current.in_time_zone("America/Toronto").to_date)
    @recipient = user
    @comparison = comparison
    @holiday = comparison.holiday
    @missing_people = comparison.missing_people
    @frontend_url = ENV.fetch("FRONTEND_URL", "https://listygifty.com")
    @unsubscribe_url = email_preferences_url(user)
    @digest_date = date.strftime("%A, %B %-d")
    @festive = date.month.in?([ 11, 12 ])
    @colors = @festive ? DigestMailer::FESTIVE_COLORS : DigestMailer::CLASSIC_COLORS

    count = @missing_people.size
    subject = "🎁 #{count} #{count == 1 ? 'person' : 'people'} you bought for last year #{count == 1 ? 'isn\'t' : 'aren\'t'} on #{@holiday.name} yet"

    mail(to: user.email, subject: subject) do |format|
      format.html { render layout: false }
      format.text { render layout: false }
    end
  end

  private

  def email_preferences_url(user)
    "#{@frontend_url}/email-preferences/#{user.email_preferences_token}"
  end

  def list_url(holiday)
    "#{@frontend_url}/holidays/#{holiday.id}"
  end

  def person_list_url(holiday, person)
    "#{@frontend_url}/holidays/#{holiday.id}?person=#{person.id}"
  end

  def countdown_line(holiday, days_until)
    case days_until
    when 0 then "Today is #{holiday.name}"
    when 1 then "1 day until #{holiday.name}"
    else "#{days_until} days until #{holiday.name}"
    end
  end

  def idea_preview(ideas)
    shown = ideas.first(MAX_IDEAS_SHOWN).map(&:name)
    remaining = ideas.size - shown.size
    remaining.positive? ? "#{shown.join(', ')} (+#{remaining} more)" : shown.join(", ")
  end

  def gift_names_preview(gifts)
    names = gifts.map(&:name).uniq
    shown = names.first(MAX_LAST_YEAR_GIFTS_SHOWN)
    remaining = names.size - shown.size
    remaining.positive? ? "#{shown.join(', ')} (+#{remaining} more)" : shown.join(", ")
  end
end
