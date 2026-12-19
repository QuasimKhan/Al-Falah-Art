import { useParams } from "react-router-dom";
import { Enquiry } from "./Enquiry";
export function ProductDetail() {
    const { slug } = useParams();
    return <Enquiry key={slug} slug={slug} />;
}
