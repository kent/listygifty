# The morning status of one gift list, for members who turned it on.
class ListStatusMailer < ApplicationMailer
  COUNT_LABELS = { to_buy: "to buy", ideas: "idea", waiting: "waiting to ship", to_wrap: "to wrap" }.freeze
  NUDGES = {
    buying: "Time to finish buying.",
    deliveries: "Check that everything bought is on its way.",
    wrapping: "Time to get everything wrapped."
  }.freeze

  helper_method :gift_url, :badge_colors

  def daily_status(user, holiday, date: Time.current.in_time_zone("America/Toronto").to_date, status: GiftListStatus.new(holiday, on: date))
    @recipient = user
    @holiday = holiday
    @status = status
    @sections = status.sections
    @frontend_url = ENV.fetch("FRONTEND_URL", "https://listygifty.com")
    @list_url = "#{@frontend_url}/holidays/#{holiday.id}"
    @status_date = date.strftime("%A, %B %-d")
    @festive = date.month.in?([ 11, 12 ])
    @colors = @festive ? DigestMailer::FESTIVE_COLORS : DigestMailer::CLASSIC_COLORS
    @summary = summary
    @nudge = [ countdown, NUDGES[status.phase] ].compact.join(" ")
    @progress = progress

    mail(to: user.email, subject: "🎁 #{holiday.name}: #{@summary}") do |format|
      format.html { render layout: false }
      format.text
    end
  end

  private

  # "8 to buy, 18 ideas, 27 waiting to ship", in the order the email shows them.
  def summary
    @sections.map do |section|
      label = COUNT_LABELS.fetch(section.key)
      label = label.pluralize(section.gifts.size) if section.key == :ideas
      "#{section.gifts.size} #{label}"
    end.join(", ")
  end

  def countdown
    return if @status.days_left.nil?

    @status.days_left.zero? ? "Today's the day." : "#{@status.days_left} #{'day'.pluralize(@status.days_left)} to go."
  end

  def progress
    gifts = "#{@status.total} #{'gift'.pluralize(@status.total)}"
    return "#{@status.finished.size} of #{gifts} wrapped" if @status.phase == :wrapping

    "#{@status.here_count} of #{gifts} have arrived"
  end

  def gift_url(gift)
    "#{@list_url}?gift=#{gift.id}"
  end

  # The same badge colors as the gift digest.
  def badge_colors(status_name)
    case status_name.to_s.downcase
    when /transit|shipped|shipping/
      @festive ? [ "#164e63", "#a5f3fc" ] : [ "#cffafe", "#155e75" ]
    else
      @festive ? [ "#14532d", "#a6f4c1" ] : [ "#dcfce7", "#166534" ]
    end
  end
end
