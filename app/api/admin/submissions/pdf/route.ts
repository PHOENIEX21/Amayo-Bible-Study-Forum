import {NextResponse} from 'next/server';
import {z} from 'zod';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {getAdminApiSession} from '@/lib/api-access';
import {db} from '@/lib/db';

type PdfSubmission={
  participant_name:string;
  submitted_at:Date|string;
  question_text:string;
  answer_text:string;
  maximum_marks:string|number;
  marks_awarded:string|number|null;
};

export async function GET(request:Request){
  const {response:authResponse}=await getAdminApiSession();
  if(authResponse)return authResponse;
  const url=new URL(request.url);
  const quizId=url.searchParams.get('quizId');
  const date=url.searchParams.get('date');
  if(!z.string().uuid().safeParse(quizId).success||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')){
    return NextResponse.json({error:'Select a valid quiz day.'},{status:400});
  }
  try{
    const [quiz]=await db()<{title:string;timezone:string}[]>`
      SELECT title,timezone FROM amayo_quizzes WHERE id=${quizId}::uuid
    `;
    if(!quiz)return NextResponse.json({error:'Quiz not found.'},{status:404});
    const rows=await db()<PdfSubmission[]>`
      SELECT u.full_name AS participant_name,s.submitted_at,q.question_text,a.answer_text,
        q.maximum_marks,a.marks_awarded
      FROM amayo_quiz_submissions s
      JOIN amayo_users u ON u.id=s.participant_id
      JOIN amayo_quiz_answers a ON a.submission_id=s.id
      JOIN amayo_quiz_questions q
        ON q.quiz_id=a.quiz_id AND q.version=a.version AND q.id=a.question_id
      JOIN amayo_quizzes quiz ON quiz.id=s.quiz_id
      WHERE s.quiz_id=${quizId}::uuid
        AND to_char(s.submitted_at AT TIME ZONE quiz.timezone,'YYYY-MM-DD')=${date}
      ORDER BY s.submitted_at,u.full_name,q.order_index
    `;
    const pdf=await PDFDocument.create();
    const font=await pdf.embedFont(StandardFonts.Helvetica);
    const bold=await pdf.embedFont(StandardFonts.HelveticaBold);
    let page=pdf.addPage([595.28,841.89]);
    let y=805;
    const write=(text:string,size:number,boldText=false)=>{
      const clean=text.replace(/[^\x20-\x7E]/g,' ').replace(/\s+/g,' ').trim();
      const chunks=[];
      for(let start=0;start<clean.length;start+=92)chunks.push(clean.slice(start,start+92));
      for(const chunk of chunks){
        if(y<45){page=pdf.addPage([595.28,841.89]);y=805;}
        page.drawText(chunk,{x:42,y,size,font:boldText?bold:font});
        y-=size+5;
      }
    };
    write(quiz.title,18,true);
    write(`Submission date: ${date}`,11,true);
    write(`Participants: ${new Set(rows.map(row=>row.participant_name)).size}`,11);
    write(`Answers: ${rows.length}`,11);
    y-=8;
    let current='';
    for(const row of rows){
      if(row.participant_name!==current){
        current=row.participant_name;
        y-=8;
        write(current,13,true);
        write(`Submitted: ${new Date(row.submitted_at).toISOString()}`,9);
      }
      write(row.question_text,10,true);
      write(row.answer_text,10);
      write(`Marks: ${row.marks_awarded===null?'Not reviewed':row.marks_awarded} / ${row.maximum_marks}`,9,true);
      y-=8;
    }
    if(!rows.length)write('No submissions were received for this date.',11);
    const bytes=await pdf.save();
    const body=new Uint8Array(bytes).buffer;
    return new NextResponse(body,{
      headers:{
        'Content-Type':'application/pdf',
        'Content-Disposition':`attachment; filename=\"${quiz.title.replace(/[^a-z0-9]+/gi,'-')}-${date}.pdf\"`,
        'Cache-Control':'no-store'
      }
    });
  }catch(error){
    console.error('Submission PDF failed',error);
    return NextResponse.json({error:'Could not create the submission PDF.'},{status:500});
  }
}
