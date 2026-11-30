import { expect, test } from "vitest";
import { paymentConfig } from "../src/config";
const env={TELEGRAPH_BASE_URL:"https://example.invalid",AGENT_PRIVATE_KEY:`0x${"1".repeat(64)}`,PAY_NETWORK:"eip155:84532",PAY_ASSET:`0x${"1".repeat(40)}`,PAY_MAX_PER_CALL:"10000"};
test("escrow is the default and exact remains explicitly selectable",()=>{
 expect(paymentConfig(env).rail).toBe("escrow");
 expect(paymentConfig({...env,PAY_RAIL:"exact"}).rail).toBe("exact");
});
test.each([{PAY_RAIL:"other"},{PAY_MAX_PER_CALL:"0"},{PAY_MAX_PER_CALL:"-1"},{AGENT_PRIVATE_KEY:"bad"},{PAY_ASSET:"bad"},{PAY_NETWORK:"mainnet"},{TELEGRAPH_BASE_URL:"http://example.invalid"}])("rejects invalid config %j",bad=>{
 expect(()=>paymentConfig({...env,...bad})).toThrow();
});
