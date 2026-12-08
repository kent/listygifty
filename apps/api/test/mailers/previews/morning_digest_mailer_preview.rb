class MorningDigestMailerPreview < ActionMailer::Preview
  def unbought_ideas
    user = User.new(email: "kent@example.com", first_name: "Kent", email_preferences_token: "preview-token")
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

  def last_year_recipients
    user = User.new(email: "kent@example.com", first_name: "Kent", email_preferences_token: "preview-token")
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
end
