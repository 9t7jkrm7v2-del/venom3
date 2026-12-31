import Capacitor
import HealthKit

/// Reads the daily step count from Apple Health. Read only: nothing is ever written, and no other data type is requested.
@objc(HealthStepsPlugin)
public class HealthStepsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthStepsPlugin"
    public let jsName = "HealthSteps"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "dailySteps", returnType: CAPPluginReturnPromise)
    ]
    private let store = HKHealthStore()
    private let steps = HKQuantityType(.stepCount)

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        store.requestAuthorization(toShare: [], read: [steps]) { _, error in
            if let error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    /// Totals per calendar day. HealthKit merges iPhone and Apple Watch, so steps are not counted twice.
    @objc func dailySteps(_ call: CAPPluginCall) {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: call.getString("timeZone") ?? "") ?? .current
        let count = max(1, min(call.getInt("days") ?? 14, 60))
        let today = calendar.startOfDay(for: Date())
        guard let from = calendar.date(byAdding: .day, value: 1 - count, to: today) else {
            call.reject("bad range")
            return
        }
        let query = HKStatisticsCollectionQuery(
            quantityType: steps,
            quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: nil),
            options: .cumulativeSum,
            anchorDate: today,
            intervalComponents: DateComponents(day: 1)
        )
        let format = DateFormatter()
        format.calendar = calendar
        format.locale = Locale(identifier: "en_US_POSIX")
        format.timeZone = calendar.timeZone
        format.dateFormat = "yyyy-MM-dd"
        query.initialResultsHandler = { _, result, error in
            guard let result else {
                call.reject(error?.localizedDescription ?? "no data")
                return
            }
            var days: [[String: Any]] = []
            result.enumerateStatistics(from: from, to: Date()) { day, _ in
                let value = day.sumQuantity()?.doubleValue(for: .count()) ?? 0
                days.append(["date": format.string(from: day.startDate), "steps": value])
            }
            call.resolve(["days": days])
        }
        store.execute(query)
    }
}
