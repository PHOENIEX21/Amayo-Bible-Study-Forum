import {NextResponse} from 'next/server';
import {isAiProviderAvailable} from '@/lib/ai-marking';

export async function GET(){
  return NextResponse.json({
    available:isAiProviderAvailable(),
    geminiKeyConfigured:Boolean(process.env.GEMINI_API_KEY?.trim()),
    adultsOnlyEnabled:process.env.GEMINI_PRODUCTION_ADULTS_ONLY==='true'
  },{headers:{'Cache-Control':'no-store'}});
}
