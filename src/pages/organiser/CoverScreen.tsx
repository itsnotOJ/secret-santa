import cover from '../../assets/cover.webp';
import { REVEAL_PATH } from '../../lib/routes.ts';
import '../../styles/cover.css';

interface Props {
  onStart: () => void;
}

/** The wrapped present a new organiser sees first. The button sits on its gift tag. */
export default function CoverScreen({ onStart }: Props) {
  return (
    <main className="cover">
      <div className="cover__text">
        <h1>Secret Santa</h1>
        <p>
          Add everyone&apos;s names, shuffle, and send each person a private link to see who
          they&apos;re buying for. <span>No sign-up.</span>
        </p>
        {/* For someone whose own link didn't open: the paste screen. */}
        <a className="cover__link" href={REVEAL_PATH}>
          Received a message? Open it here
        </a>
      </div>
      <div className="cover__art">
        <div className="cover__picture">
          <img src={cover} alt="" width="1239" height="1269" fetchPriority="high" />
          <div className="cover__tag">
            <button type="button" className="button" onClick={onStart}>
              Start now
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
