import { CLASSROOM_ENABLED } from "@font/ui/features";
import type {PracticeResult,PracticeSummary,PublicPractice,Submission} from './types';
export const listPractices=(page=1,view:"active"|"removed"="active")=>({url:'/reading-practices',method:'GET',data:{page,pageSize:12,view},__responseType:undefined as unknown as {list:PracticeSummary[];total:number}});
export const getPractice=(id:number)=>({url:`/reading-practices/${id}`,method:'GET',__responseType:undefined as unknown as PublicPractice});
export const getResult=(id:number)=>({url:`/reading-practices/${id}/result`,method:'GET',__responseType:undefined as unknown as PracticeResult});
export const submitPractice=(id:number,data:Submission)=>({url:`/reading-practices/${id}/submissions`,method:'POST',data,__responseType:undefined as unknown as PracticeResult});
export function practiceActionPath(action: unknown, mobile: boolean): string | null {
  if (!CLASSROOM_ENABLED) return null;
  const item = action as { type?: string; practiceId?: number } | null;
  return item?.type === "reading_practice" && Number.isInteger(item.practiceId) && Number(item.practiceId) > 0
    ? `${mobile ? "/mobile" : "/englishWorld"}/reading-practices/${item.practiceId}`
    : null;
}

export const setPracticeRemoved=(id:number,removed:boolean)=>({url:`/reading-practices/${id}/${removed?'remove':'restore'}`,method:'POST',data:{},__responseType:undefined as unknown as {practiceId:number;removed:boolean}});
