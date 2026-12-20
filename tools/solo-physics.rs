// Scalar entry points for the generated ES module. See solo-physics.sh.
#[path = "../server/crates/sim/src/physics.rs"]
mod physics;

use physics::{rider_physics, Body, PhysicsParams, StepInput};

#[no_mangle]
pub fn solo_step(weight: f64, speed: f64, power: f64, grade: f64, dt: f64) -> f64 {
    let params = PhysicsParams::default();
    let input = StepInput {
        rider_mass_kg: weight,
        body: Body::bike(&params, weight),
        speed,
        power_watts: power,
        grade_percent: grade,
        cda_factor: 1.0,
    };
    physics::step_speed(&params, &input, dt)
}

#[no_mangle]
pub fn bike_mass(weight: f64) -> f64 {
    rider_physics(&PhysicsParams::default(), weight).mass_kg
}

#[no_mangle]
pub fn drag_area(weight: f64) -> f64 {
    rider_physics(&PhysicsParams::default(), weight).cda_m2
}

#[no_mangle]
pub fn rolling() -> f64 {
    PhysicsParams::default().crr
}

#[no_mangle]
pub fn air_density() -> f64 {
    PhysicsParams::default().air_density
}
