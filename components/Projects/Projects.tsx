'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence } from 'framer-motion';
import { Icon } from '@iconify/react';
import { useLenis } from 'lenis/react';

import { LiveSite } from 'components/LiveSite/LiveSite';
import { LiveSiteButton } from 'components/LiveSite/LiveSiteButton';
import Magnet from 'components/Magnet/Magnet';
import { PageHead } from 'components/PageHead/PageHead';
import { Reveal } from 'components/Motion/Reveal';
import { liveScreen, onFrontScreen } from 'components/World/liveScreen';
import { worldStore } from 'components/World/worldStore';

import { projectPath, projectSlugFromPath } from '@/utils/projectPaths';

import ProjectArt from './ProjectArt/ProjectArt';
import ProjectDetailsModal from './ProjectDetailsModal/ProjectDetailsModal';
import { techIconClass } from './techIcon';

import type { CSSProperties, MouseEvent } from 'react';
import type { Project, Projects as ProjectsProps, Technology } from '@/types';

import './Projects.scss';

const snippet = (text: string, max = 170) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, text.lastIndexOf(' ', max));
  return `${cut.replace(/[\s,.;:–-]+$/, '')}…`;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Up to five tech chips, fewer when the names are long, so chips stay on ~2 rows */
const pickTechs = (technologies: Technology[], budget = 52) => {
  const picked: Technology[] = [];
  let used = 0;
  for (const t of technologies) {
    if (picked.length === 5 || (picked.length > 0 && used + t.name.length > budget)) break;
    picked.push(t);
    used += t.name.length;
  }
  return picked;
};

/** Very wide artwork (logos, banners) is shown whole on a plate instead of cropped */
const isLogo = (size: { width: number; height: number }) => size.width / size.height > 2.2;

const siteHost = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
};

/** Modified / middle clicks keep their browser behaviour (new tab, etc.) */
const plainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * The switch on the housing of the screen in front, for a site that can be
 * used right there. It keeps to the 3D screen's lower edge once that has
 * settled (the world says where it is); with the world off it sits on the
 * flat shot's, by CSS alone
 */
function ScreenSwitch({
  name,
  index,
  onOpen,
}: {
  name: string;
  index: number;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let [x, y] = [NaN, NaN];
    const place = () => {
      const el = ref.current;
      const cell = el?.closest('.proj-hud__screen');
      if (!el || !cell) return;
      const { front } = liveScreen;
      const on = front.index === index && front.settled;
      el.toggleAttribute('data-on', on);
      if (!on) return;
      const box = cell.getBoundingClientRect();
      const nextX = front.rect.x + front.rect.width / 2 - box.left;
      const nextY = front.rect.y + front.rect.height - box.top;
      // The screen gives a little as the pointer moves; the switch need not
      if (Math.abs(nextX - x) < 1.5 && Math.abs(nextY - y) < 1.5) return;
      [x, y] = [nextX, nextY];
      el.style.setProperty('--at-x', `${Math.round(x)}px`);
      el.style.setProperty('--at-y', `${Math.round(y)}px`);
    };
    place();
    window.addEventListener('resize', place);
    const stop = onFrontScreen(place);
    return () => {
      stop();
      window.removeEventListener('resize', place);
    };
  }, [index]);

  return (
    <div ref={ref} className="proj-hud__switch">
      <LiveSiteButton name={name} onClick={onOpen} />
    </div>
  );
}

/**
 * The project in front of the camera, written around its screen: number and
 * title above left, stack above right, summary and actions below. The
 * middle is left to the 3D screen (or, without the world, the shot itself).
 */
function ProjectHud({
  project,
  number,
  total,
  onOpen,
  onUse,
}: {
  project: Project;
  number: number;
  total: number;
  onOpen: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Opens the project's live site on its screen */
  onUse: () => void;
}) {
  const { title, slug, description, startDate, thumbnail, technologies, url, embed } = project;
  const name = title.trim();
  const preview = project.images?.[0];
  const logo = !!preview && isLogo(preview.size);
  const techs = pickTechs(technologies);
  const extra = technologies.length - techs.length;

  return (
    <article className="proj-hud" aria-labelledby={`project-${slug}`}>
      <header className="proj-hud__head">
        <p className="proj-hud__meta">
          <span className="proj-hud__no">
            {pad(number)}
            <span className="proj-hud__of"> / {pad(total)}</span>
          </span>
          <span className="proj-hud__rule" aria-hidden="true" />
          <span>{startDate}</span>
          {url && (
            <span className="proj-hud__live">
              <span className="proj-hud__live-dot" aria-hidden="true" />
              Live
            </span>
          )}
        </p>
        <h2 id={`project-${slug}`} className="proj-hud__title">
          {name}
        </h2>
      </header>

      <ul className="proj-hud__tech" aria-label="Key technologies">
        {techs.map((t) => (
          <li key={t.name}>
            <Icon
              icon={t.class}
              width={14}
              height={14}
              className={techIconClass(t.class)}
              aria-hidden="true"
            />
            {t.name}
          </li>
        ))}
        {extra > 0 && (
          <li className="proj-hud__more">
            +{extra}
            <span className="sr-only"> more</span>
          </li>
        )}
      </ul>

      {/* The 3D screen shows through here; without the world, the shot itself */}
      <div className="proj-hud__screen">
        <div className="proj-hud__shot" aria-hidden="true">
          {preview && !logo ? (
            <Image
              src={preview.url}
              alt=""
              fill
              sizes="(min-width: 900px) 56vw, 100vw"
              className="proj-hud__img"
            />
          ) : (
            <ProjectArt icon={thumbnail} tone={number} showIcon={!preview} />
          )}
          {preview && logo && (
            <span className="proj-hud__plate">
              <Image src={preview.url} alt="" fill sizes="320px" className="proj-hud__logo" />
            </span>
          )}
        </div>
        {url && embed && <ScreenSwitch name={name} index={number - 1} onOpen={onUse} />}
      </div>

      <p className="proj-hud__desc">{snippet(description)}</p>

      <div className="proj-hud__actions">
        {/* A real link (crawlable, opens in a new tab) that opens the modal on a plain click */}
        <Link
          href={projectPath(slug)}
          prefetch={false}
          className="btn btn--primary proj-hud__btn"
          onClick={onOpen}
          aria-haspopup="dialog"
          aria-label={`View details for ${name}`}
        >
          <span>View details</span>
          <Icon icon="ph:arrow-up-right-bold" width={15} height={15} aria-hidden="true" />
        </Link>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="proj-hud__site">
            <Icon icon="ph:globe-hemisphere-west-bold" width={15} height={15} aria-hidden="true" />
            <span>{siteHost(url)}</span>
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </article>
  );
}

/** Scroll that comes to rest on the ride glides to the nearest stop, after this long (ms) */
const snapAfter = 160;
const snapEase = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * The projects page is a ride down the helix. A runway of scroll (one step
 * per project, starting where the sticky stage docks under the header)
 * drives `worldStore.projectFocus`; the camera descends the spiral to face
 * each screen, centred and large, while the stage writes that project's
 * details around it and an index links to every project. Scroll that comes
 * to rest on the ride snaps to the nearest project (or back to the top),
 * and the first project's details stay hidden until its stage docks. Past
 * the last project the camera descends with the page. Without
 * the 3D world the ride is the same, but the stage shows each project's own
 * screenshot where the 3D screen would be, and nothing waits.
 */
export const Projects = ({ projects }: { projects: ProjectsProps }) => {
  const { label, items } = projects;
  const tourRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const lenis = useLenis();

  // The open project lives in the URL: opening one pushes /projects/<slug>
  // without a navigation (the page stays mounted underneath), so the address
  // is shareable, refresh lands on the full project page and Back closes it.
  const openSlug = projectSlugFromPath(usePathname());
  const selected = openSlug ? items.findIndex((p) => p.slug === openSlug) : -1;
  // The project whose live site is in use on its screen, -1 for none
  const [live, setLive] = useState(-1);
  /** Whichever has taken over from the scroll: an open project, or a live site */
  const pinned = selected >= 0 ? selected : live;

  /**
   * Scroll runway: the scroll at which the stage docks under the header,
   * where the ride starts, and how much scroll each project takes (0 when
   * there's nothing to ride). Project i is in front at docked + step * i
   */
  const runway = useCallback(() => {
    const tour = tourRef.current;
    const stage = stageRef.current;
    if (!tour || !stage) return { docked: 0, step: 0 };
    const top = tour.getBoundingClientRect().top + window.scrollY;
    return {
      docked: top - (parseFloat(getComputedStyle(stage).top) || 0),
      step: (tour.offsetHeight - stage.offsetHeight) / Math.max(1, items.length - 1),
    };
  }, [items.length]);

  // Scroll position → the project the camera faces (an open project wins)
  useEffect(() => {
    const tour = tourRef.current;
    if (!tour) return;
    let lane = runway();
    let frame = 0;
    const root = document.documentElement;
    const update = () => {
      frame = 0;
      if (pinned >= 0) {
        worldStore.projectFocus = pinned;
        worldStore.projectIntro = 0;
        worldStore.projectTail = 0;
        return;
      }
      const stage = stageRef.current;
      if (lane.step < 10) {
        stage?.removeAttribute('data-waiting');
        return;
      }
      const focus = Math.min(
        Math.max((window.scrollY - lane.docked) / lane.step, 0),
        items.length - 1
      );
      worldStore.projectFocus = focus;
      // Past the last project the camera descends with the page, so the last
      // screen scrolls away with its copy
      const last = lane.docked + lane.step * (items.length - 1);
      worldStore.projectTail = Math.max(window.scrollY - last, 0) / window.innerHeight;
      // The first screen comes forward as the stage docks, not under the page
      // head, and its details wait for it
      const intro =
        lane.docked > 1 ? Math.min(Math.max(1 - window.scrollY / lane.docked, 0), 1) : 0;
      worldStore.projectIntro = intro;
      stage?.toggleAttribute('data-waiting', intro > 0.12);
      // A screen is in front: the page's edge wash would lie over it, so the
      // stage shades its own edges instead (Projects.scss)
      root.toggleAttribute('data-ride', intro <= 0.12 && worldStore.projectTail < 0.4);
      setActive(Math.round(focus));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(() => {
      lane = runway();
      schedule();
    });
    update();
    resize.observe(tour);
    resize.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener('scroll', schedule);
      root.removeAttribute('data-ride');
      worldStore.projectFocus = -1;
      worldStore.projectIntro = 0;
      worldStore.projectTail = 0;
    };
  }, [items.length, runway, pinned]);

  const goTo = useCallback(
    (index: number, instant = false) => {
      const lane = runway();
      if (lane.step < 10) {
        setActive(index);
        return;
      }
      const y = lane.docked + lane.step * index;
      const reduce = instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (lenis) lenis.scrollTo(y, { immediate: reduce, force: instant });
      else window.scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
    },
    [lenis, runway]
  );

  // Snapping: once scroll comes to rest on the ride, glide to the nearest
  // project (or back to the top of the page); past the last one it is free.
  // Any scroll input interrupts the glide (Lenis stops programmatic scrolls)
  useEffect(() => {
    if (!lenis || pinned >= 0) return;
    let timer = 0;
    let pressed = false;
    const settle = () => {
      const lane = runway();
      if (pressed || lane.step < 10) return;
      // Still gliding (slow frames can space scroll events out): wait for rest
      if (lenis.isScrolling) {
        rest();
        return;
      }
      const y = window.scrollY;
      const stops = items.map((_, i) => lane.docked + lane.step * i);
      if (y > stops[stops.length - 1] + lane.step / 2) return;
      if (lane.docked > 1) stops.unshift(0);
      const nearest = stops.reduce((best, stop) =>
        Math.abs(stop - y) < Math.abs(best - y) ? stop : best
      );
      if (Math.abs(nearest - y) < 2) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      lenis.scrollTo(nearest, { duration: 0.75, easing: snapEase, immediate: reduce });
    };
    function rest() {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, snapAfter);
    }
    // Dragging the scrollbar (or a finger still down) is not at rest
    const press = () => {
      pressed = true;
    };
    const release = () => {
      pressed = false;
      rest();
    };
    lenis.on('scroll', rest);
    window.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => {
      window.clearTimeout(timer);
      lenis.off('scroll', rest);
      window.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
    };
  }, [items, lenis, runway, pinned]);

  const open = useCallback((e: MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    window.history.pushState({ projectModal: true }, '', projectPath(slug));
  }, []);

  const close = useCallback(() => {
    if (window.history.state?.projectModal) window.history.back();
    else window.history.replaceState(null, '', '/projects');
  }, []);

  // Back to the ride where it was left: a window resized meanwhile has moved every stop
  const closeLive = useCallback(() => {
    setLive(-1);
    requestAnimationFrame(() => goTo(live, true));
  }, [goTo, live]);

  // The rail runs sideways on narrow screens: keep the project in front in sight there
  const railRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const rail = railRef.current;
    const link = rail?.children[active];
    if (!rail || !(link instanceof HTMLElement) || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({
      left: link.offsetLeft - (rail.clientWidth - link.offsetWidth) / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [active]);

  const current = items[Math.min(active, items.length - 1)];
  const liveProject = live >= 0 ? items[live] : null;
  const selectedProject = selected >= 0 ? items[selected] : null;

  return (
    <section className="page projects" aria-labelledby="projects-heading">
      <PageHead
        id="projects-heading"
        index="03"
        label={label}
        title="Selected"
        accent="projects"
        sub="A cross-section of platforms, tools and architectures, from passion projects to enterprise applications shipped in production."
      >
        <p className="projects__hint">
          <Icon icon="ph:mouse-scroll-bold" width={16} height={16} aria-hidden="true" />
          <span>
            <span className="projects__hint-ride">Scroll to ride the helix</span>
            <span className="projects__hint-plain">Scroll to browse</span> · {pad(items.length)}{' '}
            projects
          </span>
        </p>
      </PageHead>

      <div
        ref={tourRef}
        className="projects__tour"
        style={{ '--steps': items.length } as CSSProperties}
      >
        <div ref={stageRef} className="projects__stage">
          <nav className="projects__index" aria-label="Projects">
            <ol ref={railRef} data-lenis-prevent-horizontal>
              {items.map((project, i) => (
                <li key={project.slug}>
                  <Link
                    href={projectPath(project.slug)}
                    prefetch={false}
                    className="projects__index-link"
                    aria-current={i === active ? 'true' : undefined}
                    onClick={(e) => {
                      if (!plainClick(e)) return;
                      e.preventDefault();
                      goTo(i);
                    }}
                  >
                    <span aria-hidden="true">{pad(i + 1)}</span>
                    <span className="projects__index-name">{project.title.trim()}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </nav>

          {current && (
            <ProjectHud
              key={current.slug}
              project={current}
              number={items.indexOf(current) + 1}
              total={items.length}
              onOpen={(e) => open(e, current.slug)}
              onUse={() => setLive(items.indexOf(current))}
            />
          )}
        </div>
      </div>

      <Reveal as="div" className="page-nav">
        <Magnet>
          <Link href="/contact" className="btn btn--primary">
            <Icon icon="ph:paper-plane-tilt-bold" width={18} height={18} aria-hidden="true" />
            <span>Work together</span>
            <Icon icon="ph:arrow-right-bold" width={16} height={16} aria-hidden="true" />
          </Link>
        </Magnet>
        <Magnet>
          <Link href="/skills" className="btn btn--ghost">
            <Icon icon="ph:atom-bold" width={18} height={18} aria-hidden="true" />
            <span>Explore skills</span>
          </Link>
        </Magnet>
      </Reveal>

      {liveProject && (
        <LiveSite
          name={liveProject.title.trim()}
          url={liveProject.url}
          index={live}
          onClose={closeLive}
        />
      )}

      <AnimatePresence>
        {selectedProject && (
          <ProjectDetailsModal
            key={selectedProject.slug}
            project={selectedProject}
            number={selected + 1}
            onClose={close}
          />
        )}
      </AnimatePresence>
    </section>
  );
};

export default Projects;
