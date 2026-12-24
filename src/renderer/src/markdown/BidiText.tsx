import { Fragment } from 'react';
import { hasRtl, pieces } from './textDirection';

/** A plain line, such as a file's name, whose dates and addresses keep their
 *  own order inside right to left words (issue 882). */
export function BidiText({ text }: { text: string }) {
  if (!hasRtl(text)) return <>{text}</>;
  return <>{pieces(text).map((p, i) => (p.own ? <bdi key={i} dir="ltr">{p.text}</bdi> : <Fragment key={i}>{p.text}</Fragment>))}</>;
}
