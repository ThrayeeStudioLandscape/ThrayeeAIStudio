import { Database, Leaf, LockKeyhole, RotateCcw } from "lucide-react";

export default function DatabaseFreeScreen() {
  return (
    <main className="database-free-screen">
      <section className="database-free-card" aria-labelledby="database-free-title">
        <div className="database-free-brand">
          <span className="brand-mark"><Leaf size={18} /></span>
          <span className="brand-name">thrayee<span>studio</span></span>
        </div>
        <div className="database-free-icon"><Database size={22} /></div>
        <p className="eyebrow"><span className="eyebrow-dot" /> TEMPORARY DATABASE-FREE MODE</p>
        <h1 id="database-free-title">Your studio is taking a pause.</h1>
        <p className="database-free-copy">
          This temporary version is running without a database. Your saved workspace is not available,
          and no data will be stored during this session.
        </p>
        <div className="database-free-divider" />
        <h2>Unavailable in this version</h2>
        <ul className="database-free-features">
          <li><LockKeyhole size={15} /> Sign-in and account setup</li>
          <li><Database size={15} /> Projects, photos, and other saved records</li>
          <li><Database size={15} /> Saved settings, campaigns, and review history</li>
        </ul>
        <p className="database-free-note">
          <RotateCcw size={14} />
          Nothing is kept in memory; there is no temporary account or demo data.
        </p>
      </section>
    </main>
  );
}
