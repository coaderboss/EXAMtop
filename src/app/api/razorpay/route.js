import Razorpay from "razorpay";
import { NextResponse } from "next/server";
import { verifyCaller } from "../../../lib/authGuard";

export const dynamic = 'force-dynamic';

const razorpay = new Razorpay({
  key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

// 🛡️ ACTUAL PRICING CATALOG
const PLAN_PRICES = {
  "starter_pack": 49,
  "growth_pack": 99,
  "unlimited_vip": 199,
};

export async function POST(req) {
  try {
    const authCheck = await verifyCaller(req);
    if (!authCheck.authorized || authCheck.isAnonymous) {
      return NextResponse.json({ error: authCheck.message || "Unauthorized" }, { status: authCheck.status || 401 });
    }

    const { planId, userId } = await req.json(); 
    const resolvedUserId = userId ? String(userId).trim() : authCheck.callerUid;

    if (!resolvedUserId || resolvedUserId !== authCheck.callerUid) {
      return NextResponse.json({ error: "Forbidden: Account identity mismatch." }, { status: 403 });
    }
    
    if (!planId || !PLAN_PRICES[planId]) {
      return NextResponse.json({ error: "Invalid Plan Selected." }, { status: 400 });
    }

    const exactAmount = PLAN_PRICES[planId];

    const options = {
      amount: exactAmount * 100, // INR in paise
      currency: "INR",
      receipt: `rcpt_${resolvedUserId.substring(0, 5)}_${Date.now()}`,
      notes: { planId, userId: resolvedUserId }
    };

    const order = await razorpay.orders.create(options);
    return NextResponse.json(order);
  } catch (error) {
    console.error("Razorpay Error:", error);
    return NextResponse.json({ error: "Payment Gateway Error" }, { status: 500 });
  }
}