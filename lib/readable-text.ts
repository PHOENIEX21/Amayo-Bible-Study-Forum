export function formatReadableText(value:string){
  return value
    .replace(/\r\n?/g,'\n')
    .replace(/[ \t]+(?=(?:Question|Q)[ \t]+\d{1,2}[.):\-][ \t]*[A-Za-z])/gi,'\n')
    .replace(/(\s*)(\d{1,2}[.):\-]\s*[A-Za-z])/g,(match,whitespace,marker,offset,source)=>{
      const before=source.slice(0,offset);
      if(/(?:^|\n)\s*(?:Question|Q)\s*$/.test(before))return match;
      return offset===0?marker:`\n${marker}`;
    })
    .replace(/\n{3,}/g,'\n\n')
    .trim();
}

export function formatParticipantText(value:string){
  return formatReadableText(value)
    .replace(/\bAI-generated\b/gi,'automated')
    .replace(/\bAI\b/gi,'automated')
    .replace(/\bGemini\b/gi,'external service');
}
