import { useParams } from "react-router-dom";
import { api, apiUrl, fmtDate } from "../api";
import { ErrorBox, Loading, useLoad } from "../ui";

export function AcademyVerify(){
  const {number}=useParams();
  const {data,loading,error}=useLoad(()=>api<any>(`/academy/certificates/verify/${number}`),[number]);
  return <section className="block"><div className="container" style={{maxWidth:760}}><h1>Academy certificate verification</h1>{loading?<Loading/>:error?<ErrorBox text={error}/>:!data?.certificate_number||data.revoked?<div className="card verify-bad"><h2>Certificate not valid</h2><p>No valid Academy certificate was found for this number.</p></div>:<div className="card verify-ok"><h2>Valid certificate</h2><p><b>{data.student_name}</b> completed <b>{data.item_title}</b>.</p><p>Certificate number: {data.certificate_number}</p><p>Issued: {fmtDate(data.issued_at)}</p><a className="btn primary" href={apiUrl(`/academy/certificates/${data.certificate_number}.pdf`)}>Download certificate PDF</a></div>}</div></section>;
}
