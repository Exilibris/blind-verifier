/** The briefs. The answers live in answers.ts, which nothing on the side of the verifier may import. */
export const TASK_IDS = ['t01', 't02', 't03', 't04', 't05', 't06', 't07', 't08', 't09', 't10', 't11', 't12', 't13', 't14'] as const
export type TaskId = (typeof TASK_IDS)[number]

export const BRIEFS: Record<TaskId, string> = {
  t01: 'A hotel room for 3 nights at 120 per night. Take 10% off the room price, then add a city tax of 2 per night. What is the total?',
  t02: 'An office buys 5 chairs at 48 each and 2 tables at 135 each. Delivery of the whole order costs 30. What is the total?',
  t03: 'A car is rented for 4 days at 55 per day. Insurance costs 9 per day and is taken for 3 of those days. Cleaning costs 20 once. What is the total?',
  t04: 'A shop sells coffee beans at 24 per kilogram. A customer buys 750 grams of beans and one jar for 3.50. What is the total?',
  t05: 'A freelancer works 6 hours at 45 per hour and 3 hours at 60 per hour. A platform keeps 15% of the whole sum. How much does the freelancer receive?',
  t06: 'A coat costs 200. First subtract a voucher of 20, then take 25% off what is left, then add 5 for shipping. What is the total?',
  t07: 'Five friends split a bill of 640 equally. One of them, Ana, also pays 12 for her own taxi. How much does Ana pay in all?',
  t08: 'A trader buys 7 crates with 24 bottles in each. 9 bottles break. The rest are sold at 1.50 each. How much money comes in?',
  t09: 'Electricity costs 0.30 per kWh for the first 100 kWh and 0.20 for every kWh above that. A home uses 260 kWh. What is the bill?',
  t10: 'Concert tickets cost 35 each. In every group of 4 tickets, one ticket is free. A class orders 8 tickets and pays one booking fee of 6. What is the total?',
  t11: 'Dinner is 3 mains at 18 each, 2 desserts at 7 each and one bottle of wine at 30. A tip of 10% is added on the food only, not on the wine. What is the total?',
  t12: 'A laptop costs 900. The price is cut by 10%. A week later the new price is cut by another 5%. What does the laptop cost now?',
  t13: 'Two walls, each 5 m by 4 m, get one coat of paint. One litre covers 8 square metres and costs 11. What does the paint cost?',
  t14: 'A family drives 150 km to the sea and 150 km back. The car uses 6 litres per 100 km, and a litre costs 1.80. A toll of 9 is paid in each direction. What does the trip cost?',
}
