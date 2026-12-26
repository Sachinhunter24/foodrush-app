import { NextRequest } from "next/server";
import { adminDb, authenticatedUser, jsonError } from "@/lib/server/foodrush";

export async function GET(request: NextRequest) {
  try {
    const user = await authenticatedUser(request);

    if (!user) {
      return jsonError("Please login to check COD eligibility.", 401);
    }

    const db = adminDb();

    const { count, error } = await db
      .from("chakho_orders")
      .select("id", { count: "exact", head: true })
      .eq("auth_user_id", user.id)
      .eq("payment_status", "PAID")
      .eq("payment_method", "UPI");

    if (error) {
      console.error("COD eligibility lookup failed:", error.message);
      return jsonError("Unable to check COD eligibility.", 503);
    }

    return Response.json({
      eligible: (count ?? 0) > 0,
      successfulOrderCount: count ?? 0,
    });
  } catch (error) {
    console.error("COD eligibility API error:", error);
    return jsonError("Unable to check COD eligibility.", 500);
  }
}
