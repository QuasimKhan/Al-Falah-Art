import { Component, type ErrorInfo, type ReactNode } from "react";
interface Props { children: ReactNode; }
interface State { failed: boolean; }
export class RouteErrorBoundary extends Component<Props, State> {
    state: State = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch(error: Error, info: ErrorInfo) { console.error("Route rendering failed", error, info.componentStack); }
    render() {
        if (this.state.failed) return <main role="alert" className="mx-auto max-w-xl px-5 py-24 text-center"><h1 className="font-serif text-3xl">This page could not load</h1><p className="mt-3 text-sm text-stone-600">Refresh the page, or return to the catalog and try again.</p><a className="mt-6 inline-flex rounded-full bg-[#7c2638] px-5 py-3 text-sm font-semibold text-white" href="/catalog">Back to the catalog</a></main>;
        return this.props.children;
    }
}
