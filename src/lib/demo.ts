import {Photo,Analysis} from './core';
import {demoUri} from './media';
const entries=[
  ['shopping.jpg',require('../../assets/demo/shopping.jpg'),'shopping','remove','오래된 쇼핑 행사 캡처로 보임. 현재 필요 여부를 확인한 뒤 정리 가능함.'],
  ['parking.jpg',require('../../assets/demo/parking.jpg'),'parking','remove','과거 주차 위치 메모로 보임. 다시 사용할 계획이 없다면 정리 후보임.'],
  ['receipt.jpg',require('../../assets/demo/receipt.jpg'),'receipt','keep','결제 증빙이 담긴 영수증으로 보관을 권장함.'],
  ['research.jpg',require('../../assets/demo/research.jpg'),'research','keep','실험 결과와 그래프가 있어 연구 자료로 보관함.'],
  ['landscape.jpg',require('../../assets/demo/landscape.jpg'),'landscape','keep','풍경 사진으로 일회성 자료 정리 기준에 해당하지 않음.'],
  ['landscape_copy.jpg',require('../../assets/demo/landscape_copy.jpg'),'landscape','keep','동일 이미지가 있는지 코드로 확인함.'],
  ['landscape_small.jpg',require('../../assets/demo/landscape_small.jpg'),'landscape','review','해상도가 다른 유사 사진이므로 그룹 비교가 필요함.'],
  ['people.jpg',require('../../assets/demo/people.jpg'),'people','keep','인물이 담긴 추억 사진으로 분류한 보관 예시임.'],
] as const;
export async function demoPhotos():Promise<Photo[]> {return Promise.all(entries.map(async(e,i)=>({id:`demo-${i}`,uri:await demoUri(e[1]),filename:e[0],width:i>=4?i===6?512:640:480,height:i>=4?i===6?384:480:640,createdAt:Date.parse('2026-09-03T12:00:00+09:00'),source:'demo' as const})));}
export const DEMO_ANALYSES:Analysis[]=entries.map((e,i)=>({id:`demo-${i}`,category:e[2],proposal:e[3],reason:e[4],deleteRuleIds:[],protectRuleIds:[]}));
