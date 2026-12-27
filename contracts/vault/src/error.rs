use soroban_sdk::contracterror;
#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u32)]
pub enum Error {
    InvalidName = 1,
    InvalidPrice = 2,
    InvalidCap = 3,
    NegativeFee = 4,
    BudgetMismatch = 5,
    InvalidLineCount = 6,
    DuplicateCategory = 7,
    OperatorVendor = 8,
    VaultVendor = 9,
    InvalidMinimum = 10,
    InvalidMaximum = 11,
    JoinExpired = 12,
    InvalidSettlement = 13,
    InvalidPeriod = 14,
    WindowTooLong = 15,
    Overflow = 16,
    MissingState = 17,
    NotOpen = 18,
    InvalidAmount = 19,
    Overpayment = 20,
    Full = 21,
    NoDeposit = 22,
    SeatLocked = 23,
    TooFewSeats = 24,
    NotConfirmed = 25,
    UnknownCategory = 26,
    CapExceeded = 27,
    TooLateToPropose = 28,
    UnknownPayment = 29,
    NotPending = 30,
    NoSeat = 31,
    NotObjecting = 32,
    AlreadyObjected = 33,
    TooEarly = 34,
    SettlementExpired = 35,
    AlreadyAttested = 36,
    RefundUnavailable = 37,
    NothingToClaim = 38,
    AlreadyRefunded = 39,
    InvalidDeparture = 40,
    SettlementTooFar = 41,
    TooEarlyToAttest = 42,
}
pub fn ensure(condition: bool, error: Error) -> Result<(), Error> {
    if condition {
        Ok(())
    } else {
        Err(error)
    }
}
