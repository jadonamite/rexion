export const metadata = { title: "Privacy · Rexion", alternates: { canonical: "/privacy" } };

export default function Privacy() {
  return (
    <article>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated 3 December 2026</p>
      <h2>Who is responsible</h2>
      <p>Namite Studio, a remote studio, runs Rexion and is responsible for the data described here.</p>
      <h2>What we keep</h2>
      <ul>
        <li>House settings: the house name, the town, your temperature threshold and margin, and your tasks, their times and how your workers do them.</li>
        <li>Each run: the two forecasts bought, the result, and the payment receipts.</li>
        <li>The link to each job card, so a worker can open it.</li>
        <li>The day after each forecast: the temperature the town actually reached, bought from a weather record, and whether the warning was right.</li>
        <li>When a house is created: a scrambled code made from your network address, so one visitor cannot create houses without limit. The address itself is not stored, and the code is deleted after 48 hours.</li>
      </ul>
      <p>If you hold the button to speak during setup, the recording goes to Groq, a speech service, which turns it into text so Rexion can fill in the form. We do not keep the recording or the text. Nothing is saved until you check each step and press save.</p>
      <p>Read aloud on a job card uses your phone&rsquo;s own voice. Nothing leaves the phone.</p>
      <p>If you turn on messages for a house or a job card, we keep the delivery address your phone&rsquo;s browser gives us, so we can send the evening message through your phone maker&rsquo;s or browser&rsquo;s message service (Google, Apple or Mozilla). The message says whether tomorrow is hot and links to the house or the card. Tap Stop, or log out of the house, and the address is deleted.</p>
      <p>If you tick the box to get the evening card on WhatsApp, we keep your WhatsApp number (a Nigerian number), whether it is the farmer&rsquo;s or a worker&rsquo;s, and the time you agreed. We send it one message on evenings when tomorrow needs jobs. The message holds the farm name, what is coming (a hot day, rain or a cold night) and the link to the job card. WhatsApp, run by Meta, delivers the message, so Meta receives your number and the message text as our processor. Reply STOP to a message, or tap Stop in Rexion, and we stop sending to that number at once. We keep a short record that a card was sent to a number, so it is never sent twice.</p>
      <p>We do not ask for your exact farm location. Forecasts are bought for the centre of the town you choose.</p>
      <h2>Who sees it</h2>
      <p>Forecast providers receive the town and the date, never your name or house details. Payments are recorded on a public blockchain, which shows the amount and the paying wallet. Anyone holding a job card link can open that card, so share it only with your workers. The public record of how often each forecast provider was right shows only towns, dates and temperatures, never a house or its owner.</p>
      <h2>What we do not do</h2>
      <p>No advertising, no tracking cookies, no session recording, and no sale of data.</p>
      <h2>How long we keep it</h2>
      <p>House settings stay until you delete the house. Run records stay with the house so you can look back at past warnings. Message addresses stay until you stop messages, log out, or the phone&rsquo;s message service reports the address no longer works. A WhatsApp number stays until you stop messages or the house is deleted.</p>
      <h2>Your rights</h2>
      <p>You can ask to see, correct or delete your data. Depending on where you live, you may also complain to your data protection authority.</p>
    </article>
  );
}
