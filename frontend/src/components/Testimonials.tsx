import { Reveal } from "./Motion";

// Words from founders who have tried Cover Founder, as they gave them.
const QUOTES: { text: string; who: string }[] = [
  { text: "The solution is incredible, it shows a lot of promising features. This is what AI usage should be like", who: "CEO, TagRide" },
  { text: "WOW! This came in handy because I am just about to push brand visibility for my business", who: "CEO, Kunbi Music" },
  { text: "I didn't expect the Cover Founders interview to leave me with a press release I'm proud of and excited to pull people to, and being able to send it to major tech and news outlets across Nigeria, Canada and the US with the click of a button feels like such a great deal.", who: "CEO, PladoMus" },
  { text: "Fantastic product and one that I needed to push my business. Thank you CF News for giving me the opportunity to share seamlessly and completely free. Now, let’s use your channel to distribute my press releases next.", who: "CEO, theGARAGE" },
  { text: "This is really impressive. I really like the way the platform is meeting most of the real life requirements. My team and I will use it !", who: "CEO, AfrikLANG" },
  { text: "Yea, I think it is a product that can integrate with TV stations like Arise, Channels, etc, just to fit into a section of their programs to discover new founders and products, leveraging AI. Awesome", who: "CEO, KoRin Music App" },
];

export function Testimonials() {
  return (
    <section id="testimonials" aria-labelledby="testimonials-h" className="border-t border-white/15 px-4 py-20 md:px-8">
      <div className="mx-auto max-w-6xl">
        <Reveal>
          <div className="text-center">
            <h2 id="testimonials-h" className="mx-auto max-w-3xl text-3xl tracking-tight text-white md:text-5xl">What founders say after trying Cover Founder.</h2>
          </div>
        </Reveal>
      </div>
        <div className="cf-marquee-wrap mt-12 overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_6%,#000_94%,transparent)] motion-reduce:overflow-x-auto motion-reduce:[mask-image:none]" role="region" aria-label="Founder testimonials">
          <ul className="cf-marquee-quotes flex w-max items-stretch gap-5 py-3 pr-5 motion-reduce:animate-none">
            {[...QUOTES, ...QUOTES].map((q, i) => {
              const copy = i >= QUOTES.length;
              return (
                <li key={`${i}-${q.who}`} aria-hidden={copy || undefined} className={`w-[300px] shrink-0 sm:w-[360px] ${copy ? "motion-reduce:hidden" : ""}`}>
                  <figure className="flex h-full flex-col rounded-2xl border-[1.5px] border-[#222]/25 bg-[#fff] p-6 text-[#222] transition duration-300 hover:border-[#222] hover:shadow-[5px_5px_0_#222]">
                    <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-full bg-[#c0fe73] text-2xl font-extrabold leading-none">“</span>
                    <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-[#222]/90">{q.text}</blockquote>
                    <figcaption className="mt-5 border-t border-dashed border-[#222]/25 pt-4 text-sm font-bold"><span className="bg-[#c0fe73] px-1.5 py-0.5">{q.who}</span></figcaption>
                  </figure>
                </li>
              );
            })}
          </ul>
        </div>
    </section>
  );
}
