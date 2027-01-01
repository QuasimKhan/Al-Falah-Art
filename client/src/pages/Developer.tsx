import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { developerHead } from '../lib/pageHead';
import { setPageMetadata } from '../lib/metadata';
import './Developer.css';

const contacts = {
    'quasimdotdev@gmail.com': 'mailto:quasimdotdev@gmail.com',
    GitHub: 'https://github.com/QuasimKhan',
    LinkedIn: '',
    X: '',
    Portfolio: '',
};
const projects = [
    { name: 'Al-Falah Art', detail: 'E-commerce & custom print platform', href: '/' },
    {
        name: 'FocusGuard',
        detail: 'Android focus & app-blocking app',
        href: 'https://github.com/QuasimKhan/FocusGuard',
    },
    {
        name: 'Bunchly',
        detail: 'Link-in-bio SaaS',
        href: 'https://bunchly.in',
        code: 'https://github.com/QuasimKhan/Bunchly',
    },
];

export default function Developer() {
    useEffect(() => {
        const origin = document.documentElement.dataset.publicOrigin || location.origin;
        setPageMetadata({ ...developerHead, canonicalUrl: origin + '/developer' });
    }, []);
    return (
        <main lang="en" dir="ltr" className="developer">
            <div className="dev-sheet">
                <Link to="/">← Back to Al-Falah Art</Link>
                <div className="dev-title">
                    <h1>
                        Quasim <em>Khan</em>
                    </h1>
                    <p>Full-Stack Software Engineer</p>
                </div>
                <section>
                    <h2>Selected work</h2>
                    <ol>
                        {projects.map(({ name, detail, href, code }, i) => (
                            <li key={name}>
                                <small aria-hidden="true">0{i + 1}</small>
                                <h3>
                                    <a href={href}>
                                        {name} <span aria-hidden="true">↗</span>
                                    </a>
                                </h3>
                                <p>
                                    {detail}
                                    {code && (
                                        <>
                                            {' '}
                                            · <a href={code}>Source</a>
                                        </>
                                    )}
                                </p>
                            </li>
                        ))}
                    </ol>
                </section>
                <section>
                    <h2>Core stack</h2>
                    <p>
                        TypeScript, React, Next.js, Node.js, Express.js, MongoDB, MySQL, Tailwind CSS, Docker,
                        Nginx, Kubernetes, AWS, Git/GitHub
                    </p>
                </section>
                <section>
                    <h2>AI & integrations</h2>
                    <p>OpenAI GPT, Gemini, Tavily API, Stream Chat API, Razorpay Payments</p>
                </section>
                <section>
                    <h2>Connect</h2>
                    <div className="dev-links">
                        {Object.entries(contacts).map(
                            ([label, href]) =>
                                href && (
                                    <a key={label} href={href}>
                                        {label}
                                    </a>
                                ),
                        )}
                    </div>
                </section>
            </div>
        </main>
    );
}
