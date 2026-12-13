import { useEffect } from "react";
import useBenefitStore from "../../stores/useWelfareStore";

export default function useLocalBenefitData() {
  const state = useBenefitStore();
  const { retry } = state;

  useEffect(() => {
    // 화면을 옮기거나 StrictMode가 다시 실행돼도 진행 중인 요청을 공유한다.
    retry();
  }, [retry]);

  return state;
}
