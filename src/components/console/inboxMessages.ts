export interface InboxMessage {
  id: string;
  subject: string;
  salutation: string;
  paragraphs: string[];
  signOffLines: string[];
  read: boolean;
}

export function formatMayorCityName(rawCityName: string): string {
  const trimmed = rawCityName.trim();
  return trimmed ? `City of ${trimmed}` : 'The City';
}

export function createInitialInboxMessages(
  rawCityName: string,
  rawAgencyName = ''
): InboxMessage[] {
  const cityPhrase = formatMayorCityName(rawCityName);
  const cityBlank = rawCityName.trim().length === 0;
  const agencyBlank = rawAgencyName.trim().length === 0;

  const cityParagraph =
    cityBlank && !agencyBlank
      ? 'You are now sitting in the cab of the train our good friends at MetroCraft have graciously provided to transport you to your new home. The controls are simple. In honour of your appointment, we are granting you a one-time opportunity to rename our city and shape its geography, should you so desire. Choose wisely. Our citizens may be surprisingly indifferent to whatever name you decree; however, they will absolutely rebuff any and all attempts to erase their collective identity wholesale.'
      : 'You are now sitting in the cab of the train our good friends at MetroCraft have graciously provided to transport you to your new home. The controls are simple. In honour of your appointment, we are granting you a one-time opportunity to rename our city and shape its geography, should you so desire. Choose wisely.';

  const agencyParagraph =
    !cityBlank && agencyBlank
      ? 'You may also choose the name of the agency you are building. As the person in charge of said agency, you may change it later… should you so desire. While leaving your agency nameless may feel chic and avant-garde, doing so will not spare you from municipal oversight – or audits of your fare box receipts.'
      : 'You may also choose the name of the agency you are building. As the person in charge of said agency, you may change it later… should you so desire.';

  const bothBlankParagraph =
    cityBlank && agencyBlank
      ? [
          "Leaving both boxes blank is a bold administrative experiment, though our accountants remain stubbornly immune to anonymity. Perhaps you noticed the 'Hotel California' clause in your contract? You can check out any time you like, but you can never leave.",
        ]
      : [];

  return [
    {
      id: 'mayor-appointment-01',
      subject: 'Congratulations!',
      salutation: 'To our new Transit Czar,',
      paragraphs: [
        `On behalf of the ${cityPhrase}, congratulations on your appointment. You were selected from a very large pool of candidates who did not apply. Your predecessor has been reassigned to clean the biological waste material at the nuclear plant in the neighbouring region. We wish them well.`,
        cityParagraph,
        agencyParagraph,
        ...bothBlankParagraph,
        'On the lower panel you will observe some important knobs and switches. Information buttons have been provided beside them. Training Manuals are also provided for more information. Reading them is encouraged but ultimately voluntary.',
        'It is unfortunate that none of the candidates accepted our gracious offer of subcranial 7G microchip implantation to facilitate onboarding. Perhaps your successor…',
        'I digress. When you are ready, ease the lever to READY, then push on to RUN. Public transit does not run itself. Your predecessor had been under that impression, and look where they are now. Best of luck. We will be in touch. And keeping tabs on you.',
      ],
      signOffLines: ['The Office of the Mayor', cityPhrase],
      read: false,
    },
  ];
}
