# Builds and delivers sample previews of the morning gift ideas digest and
# last-year recipients check-in emails to a single recipient for testing.
class MorningDigestSamples
  SINGLE_EMAIL_REGEX = /\A[^,\s;<>]+@[^,\s;<>]+\.[^,\s;<>]+\z/

  def self.validate_recipient!(email)
    normalized = email.to_s.strip
    if normalized.blank? || normalized.include?(",") || normalized.include?(";") || !normalized.match?(SINGLE_EMAIL_REGEX)
      raise ArgumentError, "Expected a single valid email address (got #{email.inspect})"
    end

    normalized.downcase
  end

  def self.unbought_ideas(to: "kent@example.com")
    recipient = validate_recipient!(to)
    user = User.new(email: recipient, first_name: "Kent", email_preferences_token: "preview-token")
    holiday = Holiday.new(id: 1, name: "Christmas 2026", date: Date.new(2026, 12, 25))
    mom = Person.new(id: 10, name: "Mom")
    dad = Person.new(id: 11, name: "Dad")
    josh = Person.new(id: 12, name: "Josh")

    entries = [
      MorningIdeasDigest::HolidayEntry.new(
        holiday: holiday,
        days_until: 17,
        people: [
          MorningIdeasDigest::PersonEntry.new(
            person: dad,
            ideas: [
              Gift.new(id: 101, name: "Cast Iron Skillet"),
              Gift.new(id: 102, name: "Coffee Grinder"),
              Gift.new(id: 103, name: "Wool Socks"),
              Gift.new(id: 104, name: "History Book")
            ]
          ),
          MorningIdeasDigest::PersonEntry.new(
            person: josh,
            ideas: [
              Gift.new(id: 105, name: "Watercolor Paint Set")
            ]
          ),
          MorningIdeasDigest::PersonEntry.new(
            person: mom,
            ideas: [
              Gift.new(id: 106, name: "Silk Scarf"),
              Gift.new(id: 107, name: "Tea Sampler")
            ]
          )
        ]
      )
    ]

    MorningDigestMailer.unbought_ideas(user, entries, date: Date.new(2026, 12, 8))
  end

  def self.last_year_recipients(to: "kent@example.com")
    recipient = validate_recipient!(to)
    user = User.new(email: recipient, first_name: "Kent", email_preferences_token: "preview-token")
    this_year = Holiday.new(id: 2, name: "Christmas 2026", date: Date.new(2026, 12, 25))
    last_year = Holiday.new(id: 1, name: "Christmas 2025", date: Date.new(2025, 12, 25))

    comparison = LastYearRecipientsDigest::HolidayComparison.new(
      holiday: this_year,
      last_year_holidays: [ last_year ],
      days_until: 17,
      missing_people: [
        LastYearRecipientsDigest::MissingPerson.new(
          person: Person.new(id: 20, name: "Aunt Linda"),
          last_year_gifts: [ Gift.new(id: 201, name: "Cashmere Gloves"), Gift.new(id: 202, name: "Candle Set") ]
        ),
        LastYearRecipientsDigest::MissingPerson.new(
          person: Person.new(id: 21, name: "Uncle Mark"),
          last_year_gifts: [ Gift.new(id: 203, name: "Single Malt Scotch") ]
        )
      ]
    )

    MorningDigestMailer.last_year_recipients(user, comparison, date: Date.new(2026, 12, 8))
  end

  def self.deliver_to(email, dry_run: false)
    recipient = validate_recipient!(email)
    messages = [
      unbought_ideas(to: recipient),
      last_year_recipients(to: recipient)
    ]
    messages.each(&:deliver_now) unless dry_run
    messages
  end
end
