'use client';

import { useXray, xray } from 'components/World/xray';

import { useWorldPreference } from '@/hooks/useWorldPreference';

import './HowItWorks.scss';

/** The project this belongs to: the site itself */
export const portfolioSlug = 'this-portfolio';

const chapters = [
  {
    title: 'A sky for every page',
    text: 'Each page sits under its own painted sky, and the same picture lights everything in front of it, so gold foil on one page reflects amber dust and on the next reflects blue. Skies dissolve into each other while the camera flies.',
    fact: 'Eight skies, counting the light theme’s dawn, most of them under 200 KB each.',
  },
  {
    title: 'An astronaut that acts',
    text: 'There is one astronaut on the whole site: 110,000 triangles on a 28-bone skeleton. No animation files. Each pose is written down as where the limbs point, solved into bone rotations when the model loads, and blended with breath, drift and bursts of typing.',
    fact: 'Typing, waving, spacewalking and lost in space are five poses and a page of maths.',
  },
  {
    title: 'A camera, not a slideshow',
    text: 'Following a link plans a flight from wherever the camera is to wherever it needs to be, around anything in the way. The page’s copy leaves the way the camera turns and the next page arrives with the station, so the words never wait for the picture.',
    fact: 'Scrolling drives the same camera, down a tower or along a spiral of screens.',
  },
  {
    title: 'Shadows worked out in advance',
    text: 'Seams, vents and undersides on every hull are darker because the amount of sky each point can see was worked out ahead of time, 40 rays at a time, and stored in the model. It looks like expensive lighting and costs nothing to draw.',
    fact: 'Real-time shadows only follow the station you are looking at.',
  },
  {
    title: 'No stutter',
    text: 'Browsers freeze while they compile shaders and upload textures, usually at the worst moment. Here every material is compiled in the background before it is shown, screenshots are decoded on another thread, and textures go to the graphics card one a frame.',
    fact: 'Slower devices get smaller models and fewer pixels, never a different scene.',
  },
  {
    title: 'It works without any of it',
    text: 'Every word is in the page before the 3D starts. Turn 3D off, ask for reduced motion, block JavaScript or arrive on an old phone and you still get the whole site, readable and navigable from the keyboard.',
    fact: 'Accessibility is checked on every change, in both themes.',
  },
];

/** "How this world works": the case study on the portfolio's own project page */
export function HowItWorks() {
  const on = useXray();
  const { enabled, supported } = useWorldPreference();
  return (
    <section className="how" aria-labelledby="how-heading">
      <header className="how__head">
        <h2 id="how-heading" className="how__title">
          How this world works
        </h2>
        <p className="how__intro">
          Everything behind this text is drawn live in your browser. Turn on the{' '}
          <span className="how__whole">X-ray</span> to see what it is made of, on any page.
        </p>
        {supported && enabled && (
          <button type="button" className="btn btn--primary" onClick={xray.toggle}>
            <span>{on ? 'Turn off the X-ray' : 'Turn on the X-ray'}</span>
          </button>
        )}
      </header>
      <ol className="how__chapters">
        {chapters.map((chapter) => (
          <li key={chapter.title} className="how__chapter">
            <h3>{chapter.title}</h3>
            <div>
              <p>{chapter.text}</p>
              <p className="how__fact">{chapter.fact}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default HowItWorks;
