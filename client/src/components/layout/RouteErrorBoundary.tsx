import { Component, type ReactNode } from "react";
interface Props { resetKey?: string; children: ReactNode; }
interface State { failed: boolean; }
export class RouteErrorBoundary extends Component<Props, State> {
    state: State = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    componentDidCatch() { console.error("Route rendering failed"); }
    componentDidUpdate(previous: Props) {
        if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
    }
    render() {
        if (this.state.failed) return <main role="alert" className="mx-auto max-w-xl px-5 py-24 text-center"><h1 className="font-serif text-3xl">This page could not load</h1><p className="mt-3 text-sm text-stone-600">Refresh the page, or return to the catalog and try again.</p><a className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-white" href="/catalog">Back to the catalog</a></main>;
        return this.props.children;
    }
}
