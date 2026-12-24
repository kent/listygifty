class MorningDigestMailerPreview < ActionMailer::Preview
  def unbought_ideas
    MorningDigestSamples.unbought_ideas
  end

  def last_year_recipients
    MorningDigestSamples.last_year_recipients
  end
end
